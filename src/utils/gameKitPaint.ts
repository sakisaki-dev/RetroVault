import { requestSpriteImage, type SpriteImage } from '@/utils/spriteLoader';
import { NUMBER_FONT, NUMBER_KIT } from '@/utils/kitNumberTable';
import { homeUniform, pantsBands, sleeveBands, sockBands } from '@/components/collection/art/sprite/uniforms';

/**
 * The kit painter for the owner's private NFL Retro Bowl sprites (gameSprites.ts; loaded only on this Mac when a
 * sprite needs it). The save draws every player's neutral kit (800) on one fixed body template: the same pixels in the
 * same rows for every player and every pose, in three colours. Measured over the Y93 save's 484 neutral sprites (the
 * kit pixels agree at 90% or more between players, the rest are arm-dependent):
 *
 *   #bfbfbf  base cloth       #8f8f8f  its shading       #fbfffd  trim (shoulder caps, collar, belt, pants stripe, socks)
 *
 * Rows of the 64 x 64 frame (the body starts at row 27 whatever the head): 27-40 jersey and sleeves, 41-51 pants,
 * 52-55 socks, 56-58 shoes. Painting maps each colour by its row band into the club's home kit (uniforms.ts, the same
 * palette as the regular-game fallback): jersey, its shade and the sleeve stripe; pants, their shade and stripe;
 * socks. Skin, hair, shoes, gloves (#ffffff), the ball and outlines keep their own colours. The same pass reshapes the
 * body to his roll (`reshape`, below; src/config/bodyTypes.ts). No art lives here.
 */

const BASE = 0xbfbfbf;
const SHADE = 0x8f8f8f;
const TRIM = 0xfbfffd;
const BODY_TOP = 27;
const PANTS_TOP = 41;
const SOCKS_TOP = 52;
const SHOES_TOP = 56;

type RGB = [number, number, number];

/** A CSS colour (#rgb, #rrggbb, rgb(), hsl() with space or comma separators) without a canvas: Node scripts. */
const parseCss = (c: string): RGB | null => {
  const s = c.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s);
  if (hex) {
    const h = hex[1].length === 3 ? [...hex[1]].map((x) => x + x).join('') : hex[1];
    const n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const nums = (s.match(/-?[\d.]+/g) ?? []).map(Number);
  if (s.startsWith('rgb') && nums.length >= 3) return [nums[0], nums[1], nums[2]].map(Math.round) as RGB;
  if (s.startsWith('hsl') && nums.length >= 3) {
    const [h, sat, l] = [nums[0], nums[1] / 100, nums[2] / 100];
    const k = (n: number) => (n + h / 30) % 12;
    const a = sat * Math.min(l, 1 - l);
    const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
    return [f(0), f(8), f(4)].map((v) => Math.round(v * 255)) as RGB;
  }
  return null;
};

let probe: CanvasRenderingContext2D | null = null;
const rgbOf = (c: string): RGB => {
  if (typeof document === 'undefined') return parseCss(c) ?? [128, 128, 128];
  probe ??= document.createElement('canvas').getContext('2d');
  if (!probe) return [128, 128, 128];
  probe.fillStyle = '#808080';
  probe.fillStyle = c;
  const v = String(probe.fillStyle);
  if (v.startsWith('#')) {
    const n = parseInt(v.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = v.match(/(\d+),\s*(\d+),\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [128, 128, 128];
};
const shade = ([r, g, b]: RGB, f: number): RGB =>
  (f >= 0 ? [r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f] : [r * (1 + f), g * (1 + f), b * (1 + f)]).map(Math.round) as RGB;

/**
 * A club's neutral-kit palette: per band (jersey, pants, socks) the three neutral colours (as 0xRRGGBB) and the RGB
 * each becomes. Exported for scripts/kit_palettes.ts, which hands it to the widget's sprite builder
 * (scripts/widget_sprites.py), so the widget paints exactly like the site.
 */
export const paletteFor = (team: string) => {
  const u = homeUniform(team);
  const jersey = rgbOf(u.jersey);
  const pants = rgbOf(u.pants);
  const sleeve = sleeveBands(u).find(([c]) => c)?.[0] ?? u.trim;
  const pantsStripe = pantsBands(u)[0];
  return {
    jersey: { [BASE]: jersey, [SHADE]: shade(jersey, -0.32), [TRIM]: rgbOf(sleeve) } as Record<number, RGB>,
    pants: { [BASE]: pants, [SHADE]: shade(pants, -0.3), [TRIM]: pantsStripe ? rgbOf(pantsStripe) : shade(pants, 0.35) } as Record<number, RGB>,
    socks: { [TRIM]: rgbOf(u.socks), [BASE]: rgbOf(sockBands(u)[0] ?? u.socks), [SHADE]: shade(rgbOf(u.socks), -0.3) } as Record<number, RGB>,
  };
};

/** Paints the neutral kit's three colours, row band by row band, into `team`'s home kit (in place). */
const paintPixels = (px: Uint8ClampedArray, w: number, h: number, team: string) => {
  const pal = paletteFor(team);
  for (let y = BODY_TOP; y < Math.min(SHOES_TOP, h); y++) {
    const band = y < PANTS_TOP ? pal.jersey : y < SOCKS_TOP ? pal.pants : pal.socks;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (px[i + 3] < 255) continue;
      const to = band[(px[i] << 16) | (px[i + 1] << 8) | px[i + 2]];
      if (to) [px[i], px[i + 1], px[i + 2]] = to;
    }
  }
};

/**
 * BODY RESHAPE (src/config/bodyTypes.ts rolls it): whole pixel rows and columns are repeated or dropped, never scaled,
 * so the sprite stays pixel-perfect. Every save sprite is drawn on one body template (all five poses, every kit, the
 * stand-ins), measured from his feet row `foot` (58) and centre line `cx` (31.5):
 *
 *   height  rows repeated (tall) or dropped (short), in this order: a thigh row (foot - 8, row 50), a chest row below
 *           the shoulders (foot - 27, row 31), a sock row (foot - 5, row 53). Everything above moves up or down as one
 *           piece, the head untouched; the feet stay on their row, so the baseline holds.
 *   build   one column a side repeated (broad) or dropped (lean), mirrored about the centre. Down to the shoulders
 *           (rows 0-33) columns cx - 8.5 and cx + 7.5 (23 and 39: just outside the head and long hair, inside the
 *           shoulder caps, so the shoulders, a raised arm or a ball move out while the head stays whole); in the
 *           chest and hips (rows 34-48, centred on column 31) cx - 5.5 and cx + 4.5 (26 and 36: inside the jersey, so
 *           the arms and hands move out with it); in the legs and shoes (rows 49 down, centred on 31.5) 26 and 37
 *           (inside each leg: thicker legs).
 *
 * The centre line and feet row don't move, so the anchors stay right and GameSprite's centring rules hold.
 */
const reshape = (src: Uint32Array, w: number, h: number, cx: number, foot: number, rows: number, cols: number): Uint32Array => {
  let cur = src;
  if (cols) {
    const out = new Uint32Array(w * h);
    const head = foot - 24;
    const legs = foot - 9;
    for (let y = 0; y < h; y++) {
      const [L, R] = y < head ? [cx - 8.5, cx + 7.5] : y < legs ? [cx - 5.5, cx + 4.5] : [cx - 5.5, cx + 5.5];
      for (let x = 0; x < w; x++) {
        let ox = x;
        if (x <= L) ox = cols > 0 ? Math.min(x + cols, L) : x + cols;
        else if (x >= R) ox = cols > 0 ? Math.max(x - cols, R) : x - cols;
        out[y * w + x] = ox >= 0 && ox < w ? cur[y * w + ox] : 0;
      }
    }
    cur = out;
  }
  if (rows) {
    const order = [foot - 8, foot - 27, foot - 5].slice(0, Math.abs(rows));
    const list: number[] = [];
    for (let y = 0; y < h; y++) {
      if (rows < 0 && order.includes(y)) continue;
      list.push(y);
      if (rows > 0 && order.includes(y)) list.push(y);
    }
    // keep the bottom (the feet) where it was: trim the empty top, or pad it
    while (list.length > h) list.shift();
    while (list.length < h) list.unshift(-1);
    const out = new Uint32Array(w * h);
    list.forEach((sy, y) => {
      if (sy >= 0) out.set(cur.subarray(sy * w, sy * w + w), y * w);
    });
    cur = out;
  }
  return cur;
};

/**
 * A coach's or coordinator's polo (gameSprites.ts coachSpriteFor): the game draws a club polo as his white neutral
 * sprite multiplied by one club colour on his outfit pixels (`mask`: 64 rows of 16 hex digits, bit 63 - x = column x;
 * scripts/private_nfl_sprites.py checked the rule over every staff file in the save). In place.
 */
const paintPolo = (px: Uint8ClampedArray, w: number, h: number, color: string, mask: string[]) => {
  const [r, g, b] = rgbOf(color);
  for (let y = 0; y < Math.min(h, mask.length); y++) {
    const row = (mask[y] || '').padStart(16, '0');
    const hi = parseInt(row.slice(0, 8), 16) || 0;
    const lo = parseInt(row.slice(8), 16) || 0;
    if (!hi && !lo) continue;
    for (let x = 0; x < Math.min(w, 64); x++) {
      if (!((x < 32 ? hi >>> (31 - x) : lo >>> (63 - x)) & 1)) continue;
      const i = (y * w + x) * 4;
      px[i] = (r * px[i]) / 255;
      px[i + 1] = (g * px[i + 1]) / 255;
      px[i + 2] = (b * px[i + 2]) / 255;
    }
  }
};

/**
 * MIRROR a sprite left to right (a figure facing the other way) in its pixels, so a number drawn after it still reads
 * left to right (a CSS mirror would reverse the digits).
 */
const mirrorPixels = (px: Uint8ClampedArray, w: number, h: number) => {
  const src = px.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const a = (y * w + x) * 4;
      const b = (y * w + (w - 1 - x)) * 4;
      px[a] = src[b]; px[a + 1] = src[b + 1]; px[a + 2] = src[b + 2]; px[a + 3] = src[b + 3];
    }
};

/**
 * JERSEY NUMBER on a real sprite, drawn the way the NFL edition draws it (its numberize, minus the erase step: this
 * edition's files carry no baked number): his card number in the game's own 6 x 7 font (kitNumberTable.ts; a lone digit
 * at x 29, two at 26 and 31, from row 33), in the club's number colour, only on pixels that are jersey (a ball or an arm
 * in front of the chest stays in front); rows 34-35 are the chest band and take the band's accent colour. A colour that
 * would vanish on the jersey the club wears (white on white) takes the club's own dark colour. Runs after the kit paint
 * and the mirror, before the body reshape.
 */
const NUM_SLOT_X: Record<string, number> = { one: 29, left: 26, right: 31 };
const drawNumber = (px: Uint8ClampedArray, w: number, h: number, number: number, club: string) => {
  if (h < 40 || w < 38) return;
  const at = (x: number, y: number) => (y * w + x) * 4;
  const key = (x: number, y: number) => (px[at(x, y)] << 16) | (px[at(x, y) + 1] << 8) | px[at(x, y) + 2];
  const vote = (cells: number[]) => {
    const c = new Map<number, number>();
    cells.forEach((k) => c.set(k, (c.get(k) ?? 0) + 1));
    return [...c.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
  };
  const solid = (x: number, y: number) => px[at(x, y) + 3] === 255;
  const chest: number[] = [];
  for (let y = 36; y < 40; y++) for (let x = 26; x < 38; x++) if (solid(x, y)) chest.push(key(x, y));
  const jersey = vote(chest)[0];
  if (jersey === undefined) return;
  const bg: Record<number, number> = {};
  for (const y of [34, 35]) {
    const row: number[] = [];
    for (let x = 27; x < 37; x++) if (solid(x, y)) row.push(key(x, y));
    bg[y] = vote(row)[0];
  }
  const kit = NUMBER_KIT[club];
  const nc: RGB = kit?.nc ?? [255, 255, 255];
  const acc0: RGB = kit?.acc ?? nc;
  const lumOf = (c: RGB) => {
    const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const contrast = (a: RGB, b: RGB) => (Math.max(lumOf(a), lumOf(b)) + 0.05) / (Math.min(lumOf(a), lumOf(b)) + 0.05);
  const jerseyRgb: RGB = [(jersey >> 16) & 255, (jersey >> 8) & 255, jersey & 255];
  const u = homeUniform(club);
  const readable = (c: RGB, bgc: RGB): RGB => {
    if (contrast(c, bgc) >= 3) return c;
    const cands = [kit?.acc, rgbOf(u.pants), rgbOf(u.socks), rgbOf(u.trim), [0, 0, 0] as RGB, [255, 255, 255] as RGB].filter(Boolean) as RGB[];
    return cands.find((x) => contrast(x, bgc) >= 3) ?? c;
  };
  const nc2 = readable(nc, jerseyRgb);
  const bg34 = bg[34] !== undefined ? ([(bg[34] >> 16) & 255, (bg[34] >> 8) & 255, bg[34] & 255] as RGB) : jerseyRgb;
  const acc: RGB = readable(nc2 === nc ? acc0 : nc2, bg34);
  const s = String(number);
  s.split('').forEach((d, i) => {
    const slot = s.length === 1 ? 'one' : i === 0 ? 'left' : 'right';
    const g = NUMBER_FONT[`${d}|${slot}`] ?? NUMBER_FONT[`${d}|${slot === 'left' ? 'right' : 'left'}`] ?? NUMBER_FONT[`${d}|one`] ?? NUMBER_FONT[`${d}|right`] ?? NUMBER_FONT[`${d}|left`];
    if (!g) return;
    for (let gy = 0; gy < 7; gy++) {
      for (let gx = 0; gx < 6; gx++) {
        if (g[gy][gx] !== '#') continue;
        const x = NUM_SLOT_X[slot] + gx;
        const y = 33 + gy;
        if (!solid(x, y)) continue;
        const band = y === 34 || y === 35;
        if (key(x, y) !== (band ? bg[y] : jersey)) continue;
        [px[at(x, y)], px[at(x, y) + 1], px[at(x, y) + 2]] = band ? acc : nc2;
      }
    }
  });
};

export interface SpriteJob {
  /** Draw this jersey number on the chest, in this club's number colour (drawNumber) */
  number?: number;
  numberClub?: string;
  /** Mirror the figure in its pixels (a figure facing the other way), before the number is drawn */
  flip?: boolean;
  /** Paint the neutral kit into this club's home kit */
  paint?: string;
  /** Paint a coach's white polo: a CSS colour and his outfit mask (paintPolo) */
  polo?: { color: string; mask: string[] };
  /** Rows added (+) / removed (-) and columns a side (bodyTypes.ts BodyRoll) */
  rows?: number;
  cols?: number;
  /** The figure's centre line and feet row (index anchors) */
  cx?: number;
  foot?: number;
}

interface Slot {
  promise: Promise<string>;
  /** callers holding it (a sprite on screen); a slot nobody holds and still waiting for its files is dropped */
  refs: number;
  settled: boolean;
  loads: Array<() => void>;
}
const cache = new Map<string, Slot>();
/** Most processed sprites kept (a formation, search and the Record Book stay well under it). */
const CACHE_MAX = 600;

const sizeOf = (i: SpriteImage) => ('naturalWidth' in i ? [i.naturalWidth, i.naturalHeight] : [i.width, i.height]);

const slotFor = (src: string, job: SpriteJob): Slot | null => {
  const rows = job.rows ?? 0;
  const cols = job.cols ?? 0;
  const num = job.number !== undefined ? job.number : undefined;
  if (!job.paint && !job.polo && !rows && !cols && num === undefined && !job.flip) return null;
  const key = `${src}|${job.paint ?? ''}|${job.polo?.color ?? ''}|${rows},${cols}|${num ?? ''}|${num !== undefined ? job.numberClub ?? '' : ''}|${job.flip ? 'f' : ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const req = requestSpriteImage(src);
  const promise = req.promise.then((img) => {
    const c = document.createElement('canvas');
    const [iw, ih] = sizeOf(img);
    const w = (c.width = iw);
    const h = (c.height = ih);
    const ctx = c.getContext('2d');
    if (!ctx) return src;
    ctx.drawImage(img, 0, 0);
    const data = ctx.getImageData(0, 0, w, h);
    if (job.paint) paintPixels(data.data, w, h, job.paint);
    if (job.polo) paintPolo(data.data, w, h, job.polo.color, job.polo.mask);
    if (job.flip) mirrorPixels(data.data, w, h);
    if (num !== undefined) drawNumber(data.data, w, h, num, job.numberClub ?? '');
    if (rows || cols) {
      const shaped = reshape(new Uint32Array(data.data.buffer), w, h, job.flip ? w - 1 - (job.cx ?? 31.5) : job.cx ?? 31.5, job.foot ?? 58, rows, cols);
      data.data.set(new Uint8ClampedArray(shaped.buffer));
    }
    ctx.putImageData(data, 0, 0);
    return c.toDataURL('image/png');
  });
  const slot: Slot = { promise, refs: 0, settled: false, loads: [req.release] };
  promise.then(
    () => {
      slot.settled = true;
    },
    () => {
      if (cache.get(key) === slot) cache.delete(key);
    },
  );
  promise.catch(() => undefined);
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(key, slot);
  return slot;
};

/**
 * The sprite at `src` painted (job.paint) and reshaped to his body (job.rows, job.cols), as a data URL, cached per
 * sprite file x club x body (so per player key x kit x pose). Returns `src` itself when there is nothing to do.
 */
export const processSprite = (src: string, job: SpriteJob = {}): Promise<string> => {
  const slot = slotFor(src, job);
  if (!slot) return Promise.resolve(src);
  slot.refs++; // never released: a caller that is not a mounted sprite keeps the result
  return slot.promise;
};

/**
 * Same as processSprite, for a sprite on screen: `release()` when it unmounts or changes. A job still waiting for its
 * files (the row was typed past, scrolled away) is then dropped before it loads (spriteLoader.ts), so what is on screen
 * now is loaded first.
 */
export const processSpriteHeld = (src: string, job: SpriteJob = {}): { promise: Promise<string>; release: () => void } => {
  const slot = slotFor(src, job);
  if (!slot) return { promise: Promise.resolve(src), release: () => undefined };
  slot.refs++;
  let released = false;
  return {
    promise: slot.promise,
    release: () => {
      if (released) return;
      released = true;
      if (--slot.refs > 0 || slot.settled) return;
      for (const [k, v] of cache) if (v === slot) cache.delete(k);
      slot.loads.forEach((r) => r());
    },
  };
};

/** The neutral-kit sprite at `src` painted into `team`'s home kit, as a data URL (cached per sprite × club). */
export const paintNeutral = (src: string, team: string): Promise<string> => processSprite(src, { paint: team });
