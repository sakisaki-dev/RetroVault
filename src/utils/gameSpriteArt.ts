import { homeUniform, helmetWith, sleeveBands } from '@/components/collection/art/sprite/uniforms';
import { helmetFor } from '@/components/collection/art/sprite/helmets';
import { DIGITS } from '@/components/collection/art/sprite/digits';
import { faceRow, type BodyPose, type GameFace, type RegularSprites } from './gameSprites';

/**
 * Recolouring for the private Retro Bowl sprites (gameSprites.ts loads this module only when the sheets exist on this
 * machine). The game paints players in placeholder key colours; each key maps to a part of the club's home kit
 * (uniforms.ts): shirt, collar and shoulder stripes on the portraits; helmet, jersey (with a lighter and a darker shade derived from the
 * base), pants and stripe, socks on the bodies, plus a skin tone sampled from the player's face; shell and stripes on
 * the big helmet. Results are cached per sprite × frame × palette as data URLs. No art lives here.
 */

// ---------- Colours ----------

type RGB = [number, number, number];
const toInt = ([r, g, b]: RGB) => (r << 16) | (g << 8) | b;
const hex = (h: string): RGB => {
  const n = parseInt(h.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

let probe: CanvasRenderingContext2D | null = null;
const colorCache = new Map<string, RGB>();
/** Any CSS colour (#hex, hsl(...)) → RGB, through the canvas parser. */
const rgbOf = (c: string): RGB => {
  const hit = colorCache.get(c);
  if (hit) return hit;
  probe ??= document.createElement('canvas').getContext('2d');
  let out: RGB = [128, 128, 128];
  if (probe) {
    probe.fillStyle = '#808080';
    probe.fillStyle = c;
    const v = String(probe.fillStyle);
    if (v.startsWith('#')) out = hex(v);
    else {
      const m = v.match(/(\d+),\s*(\d+),\s*(\d+)/);
      if (m) out = [Number(m[1]), Number(m[2]), Number(m[3])];
    }
  }
  colorCache.set(c, out);
  return out;
};
/** Lighten (f > 0, toward white) or darken (f < 0, toward black). */
const shade = ([r, g, b]: RGB, f: number): RGB =>
  f >= 0 ? [r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f].map(Math.round) as RGB : [r * (1 + f), g * (1 + f), b * (1 + f)].map(Math.round) as RGB;

// The faces' own skin bases and the shadow tone each pairs with (sampled per face for the body's skin keys).
const FACE_SKINS: Record<string, string> = { '#74412b': '#5d3322', '#8f563b': '#5d3322', '#eec39a': '#d9a066', '#d9a066': '#ba8857' };
const SKIN_BY_SHEET: Record<0 | 1 | 2, [string, string]> = { 0: ['#74412b', '#5d3322'], 1: ['#d9a066', '#ba8857'], 2: ['#eec39a', '#d9a066'] };

type Palette = Map<number, RGB>;

const kitColors = (team: string) => {
  const u = homeUniform(team);
  const hel = helmetWith(helmetFor(team), u);
  return { u, hel };
};

const facePalette = (s: RegularSprites, team: string): Palette => {
  const { u } = kitColors(team);
  const k = s.index.faces.keys;
  // #ff0000 is the portraits' third key (shoulder stripes): the kit's first sleeve band, else its trim
  const stripe = sleeveBands(u).find(([c]) => c)?.[0] ?? u.trim;
  return new Map([
    [toInt(hex(k.shirt)), rgbOf(u.jersey)],
    [toInt(hex(k.trim)), rgbOf(u.collar ?? u.trim)],
    [toInt(hex(k.stripe ?? '#ff0000')), rgbOf(stripe)],
  ]);
};

const bodyPalette = (s: RegularSprites, team: string, skin: [string, string]): Palette => {
  const { u, hel } = kitColors(team);
  const k = s.index.bodies.keys;
  const shell = rgbOf(hel.shell);
  const jersey = rgbOf(u.jersey);
  const pants = rgbOf(u.pants);
  const m: Palette = new Map();
  const put = (key: string | undefined, c: RGB) => key && m.set(toInt(hex(key)), c);
  put(k.helmet[0], shell);
  put('#800000', shade(shell, -0.35)); // the helmet's shaded edge
  put(k.jersey[0], jersey);
  put(k.jersey[1], shade(jersey, 0.22));
  put(k.jersey[2], shade(jersey, -0.35));
  put(k.pants[0], pants);
  put(k.pants[1], u.pantsStripe ? rgbOf(u.pantsStripe) : shade(pants, -0.3));
  put(k.socks[0], rgbOf(u.socks));
  put(k.skin[0], hex(skin[0]));
  k.skin.slice(1).forEach((key) => put(key, hex(skin[1])));
  return m;
};

const helmetPalette = (s: RegularSprites, team: string): { pal: Palette; frame: number } => {
  const { hel } = kitColors(team);
  const k = s.index.helmet.keys;
  const shell = rgbOf(hel.shell);
  const striped = hel.stripe !== 'none';
  return {
    frame: striped ? 0 : 1,
    pal: new Map([
      [toInt(hex(k.shell)), shell],
      [toInt(hex(k.stripe)), striped ? rgbOf(hel.stripes[0]) : shell],
      [toInt(hex(k.stripe2)), rgbOf(hel.stripes[1] ?? hel.shell)],
    ]),
  };
};

// ---------- Recolouring ----------

const urlCache = new Map<string, string>();

/** One cell of a sheet with its key colours replaced, as a data URL (cached per sprite × frame × palette). */
const recolor = (img: HTMLImageElement, sx: number, sy: number, w: number, h: number, pal: Palette, key: string): string => {
  const hit = urlCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(img, sx, sy, w, h, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    if (!px[i + 3]) continue;
    const to = pal.get((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
    if (to) [px[i], px[i + 1], px[i + 2]] = to;
  }
  ctx.putImageData(data, 0, 0);
  const url = c.toDataURL('image/png');
  urlCache.set(key, url);
  return url;
};

const skinCache = new Map<string, [string, string]>();
/** The skin a face is drawn in (its most common skin base), for the body's skin keys. */
const skinOfFace = (s: RegularSprites, f: GameFace): [string, string] => {
  const key = `${f.skin}:${f.faceY}:${f.faceX}`;
  const hit = skinCache.get(key);
  if (hit) return hit;
  let out = SKIN_BY_SHEET[f.skin];
  const { w, h } = s.index.faces;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.drawImage(s.faces, f.faceX * w, faceRow(f) * h, w, h, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const counts = new Map<string, number>();
    for (let i = 0; i < px.length; i += 4) {
      if (!px[i + 3]) continue;
      const hx = `#${((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]).toString(16).padStart(6, '0')}`;
      if (FACE_SKINS[hx]) counts.set(hx, (counts.get(hx) ?? 0) + 1);
    }
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (best) out = [best[0], FACE_SKINS[best[0]]];
  }
  skinCache.set(key, out);
  return out;
};

export interface SpriteImage {
  src: string;
  w: number;
  h: number;
  /** His jersey number drawn over the chest, a transparent layer at 3x the cell (one layer pixel = a third of a sprite
   *  pixel, the digits' own 1-px strokes) that sits exactly over `src`; absent when he has none or the pose hides the chest */
  num?: string;
  /** Where the figure stands: the middle of his legs (x) and the last row of his feet, in sprite pixels */
  cx?: number;
  foot?: number;
}

const anchorCache = new Map<string, { cx: number; foot: number }>();
/** The figure's centre line and baseline in one sheet cell: the legs and shoes (the bottom 6 solid rows), so an arm or
 *  the ball doesn't pull it sideways (gameSprites.ts centres every sprite on it). */
const anchorOf = (img: HTMLImageElement, sx: number, sy: number, w: number, h: number) => {
  const key = `${img.src}|${sx},${sy}`;
  const hit = anchorCache.get(key);
  if (hit) return hit;
  let out = { cx: w / 2, foot: h - 1 };
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    ctx.drawImage(img, sx, sy, w, h, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    let foot = -1;
    for (let y = h - 1; y >= 0 && foot < 0; y--) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 200) foot = y;
    if (foot >= 0) {
      let lo = w;
      let hi = -1;
      for (let y = Math.max(0, foot - 5); y <= foot; y++)
        for (let x = 0; x < w; x++)
          if (px[(y * w + x) * 4 + 3] > 200) {
            lo = Math.min(lo, x);
            hi = Math.max(hi, x);
          }
      if (hi >= lo) out = { cx: (lo + hi + 1) / 2, foot };
    }
  }
  anchorCache.set(key, out);
  return out;
};

/** A player's portrait (bust) in his club's shirt. */
export const facePortrait = (s: RegularSprites, face: GameFace, team: string): SpriteImage => {
  const { w, h } = s.index.faces;
  const src = recolor(s.faces, face.faceX * w, faceRow(face) * h, w, h, facePalette(s, team), `face|${faceRow(face)}|${face.faceX}|${team}`);
  return { src, w, h };
};

// ---------- Jersey number ----------

const lum = ([r, g, b]: RGB) => {
  const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: RGB, b: RGB) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);

/** The club's number colour, or the first of its other colours that reads on the jersey (white on white takes navy). */
export const numberInk = (team: string, onJersey?: RGB): { ink: RGB; stem: RGB } => {
  const { u } = kitColors(team);
  const jersey = onJersey ?? rgbOf(u.jersey);
  const cands = [u.number, u.numberOutline, u.trim, u.pants, '#000000', '#ffffff'].map(rgbOf);
  const ink = cands.find((c) => contrast(c, jersey) >= 3) ?? cands[0];
  // rows 1-2 of each digit (the chest band's rows) take the number's shade, as the game draws them
  const stem: RGB = ink.every((v) => v > 240) ? hex('#bec6dd') : shade(ink, -0.15);
  return { ink, stem };
};

const numCache = new Map<string, string>();
/**
 * The jersey number on one body frame: solid 4 x 7 digits (sprite/digits.ts, two digits 9 wide with a 1-px gap) drawn at
 * a third of a sprite pixel over the torso, only on pixels that are jersey (an arm or the ball in front stays in front).
 * The frame's own torso decides the spot: the offset with the most jersey under the digits within a few pixels of the
 * jersey's centre; a pose that hides most of the chest draws none. `flip` mirrors the cell first (a figure facing the
 * other way), so the digits still read left to right. Cached per frame x club x number x flip; '' for none.
 */
const numberLayer = (s: RegularSprites, i: number, row: number, team: string, n: number, flip: boolean, pose: BodyPose): string => {
  const key = `num|${pose}|${i}|${team}|${n}|${flip ? 1 : 0}`;
  const hit = numCache.get(key);
  if (hit !== undefined) return hit;
  const [w, h] = s.index.bodies.cell;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  let url = '';
  if (ctx) {
    ctx.drawImage(s.bodies, i * w, row * h, w, h, 0, 0, w, h);
    const px = ctx.getImageData(0, 0, w, h).data;
    const jersey = new Set(s.index.bodies.keys.jersey.map((k) => toInt(hex(k))));
    const isJersey = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      const sx = flip ? w - 1 - x : x;
      const o = (y * w + sx) * 4;
      return px[o + 3] > 200 && jersey.has((px[o] << 16) | (px[o + 1] << 8) | px[o + 2]);
    };
    const at = (X: number, Y: number) => isJersey(Math.floor(X / 3), Math.floor(Y / 3));
    let x0 = w, x1 = -1, y0 = h, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (isJersey(x, y)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const digits = String(n).slice(0, 2).split('').map(Number);
    const gw = digits.length === 1 ? 4 : 9;
    const cells: [number, number, number][] = []; // layer x, y, digit row
    digits.forEach((d, di) => DIGITS[d].forEach((r, gy) => [...r].forEach((ch, gx) => ch === '#' && cells.push([di * 5 + gx, gy, gy]))));
    if (x1 >= x0) {
      const cx = Math.round(((x0 + x1 + 1) * 3 - gw) / 2);
      const cy = Math.round(((y0 + y1 + 1) * 3 - 7) / 2);
      let best: { dx: number; dy: number; cover: number } | null = null;
      for (let dy = -6; dy <= 6; dy++)
        for (let dx = -6; dx <= 6; dx++) {
          let cover = 0;
          cells.forEach(([gx, gy]) => at(cx + dx + gx, cy + dy + gy) && cover++);
          const better = !best || cover > best.cover || (cover === best.cover && Math.abs(dx) + Math.abs(dy) < Math.abs(best.dx) + Math.abs(best.dy));
          if (better) best = { dx, dy, cover };
        }
      if (best && best.cover >= cells.length * 0.8) {
        const L = document.createElement('canvas');
        L.width = w * 3;
        L.height = h * 3;
        const lx = L.getContext('2d');
        if (lx) {
          const { ink, stem } = numberInk(team);
          const css = ([r, g, b]: RGB) => `rgb(${r},${g},${b})`;
          cells.forEach(([gx, gy]) => {
            const X = cx + best!.dx + gx;
            const Y = cy + best!.dy + gy;
            if (!at(X, Y)) return;
            lx.fillStyle = css(gy === 1 || gy === 2 ? stem : ink);
            lx.fillRect(X, Y, 1, 1);
          });
          url = L.toDataURL('image/png');
        }
      }
    }
  }
  numCache.set(key, url);
  return url;
};

/** Every frame of an on-field pose in his club's kit, skin matched to his face (empty when the pose is unknown). */
export const bodyFrames = (s: RegularSprites, face: GameFace, team: string, pose: BodyPose, number?: number, flip = false): SpriteImage[] => {
  const p = s.index.bodies.poses[pose];
  if (!p) return [];
  const [w, h] = s.index.bodies.cell;
  const skin = skinOfFace(s, face);
  const pal = bodyPalette(s, team, skin);
  return Array.from({ length: p.frames }, (_, i) => {
    const a = anchorOf(s.bodies, i * w, p.row * h, w, h);
    const num = number === undefined ? '' : numberLayer(s, i, p.row, team, number, flip, pose);
    return {
      src: recolor(s.bodies, i * w, p.row * h, w, h, pal, `body|${pose}|${i}|${team}|${skin[0]}`),
      w,
      h,
      // a mirrored cell stands on the mirrored centre line
      cx: flip ? w - a.cx : a.cx,
      foot: a.foot,
      ...(num ? { num } : {}),
    };
  });
};

/** The big helmet in the club's shell and stripes (the striped frame, or the plain one for a stripeless shell). */
export const helmetImage = (s: RegularSprites, team: string): SpriteImage => {
  const { w, h } = s.index.helmet;
  const { pal, frame } = helmetPalette(s, team);
  return { src: recolor(s.helmet, frame * w, 0, w, h, pal, `helmet|${frame}|${team}`), w, h };
};

