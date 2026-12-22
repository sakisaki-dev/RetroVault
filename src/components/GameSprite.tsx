import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import SpritePlaceholder, { useNearViewport } from '@/components/SpritePlaceholder';
import { cn } from '@/lib/utils';
import { reducedMotion } from '@/utils/motion';
import { bannerTeamOf } from '@/utils/playerExtras';
import { findNFLTeam } from '@/utils/nflTeams';
import { bodyFor, rolePose } from '@/config/bodyTypes';
import { useFigureNumber } from '@/utils/jerseys';
import { REGULAR_POSE, SPRITE_BASELINE, SPRITE_BUST, faceFor, nflSpriteFor, useGameSprites, useSpritesLoading, type BodyPose, type FaceSubject, type SpriteAction } from '@/utils/gameSprites';

/**
 * Retro Bowl's own sprite for a player (the owner's private sprites, src/utils/gameSprites.ts). Renders nothing when
 * this machine has none (the public site), so callers can drop it in anywhere; useGameSprites() lets them choose a
 * fallback. Pixel-crisp (integer scales, image-rendering: pixelated), reduced-motion safe.
 *
 * Source, in order: the kit the owner's NFL save drew for his club; the save's neutral kit painted into the club's
 * colours (gameKitPaint.ts); for a league player the save doesn't have, one of the game's own look templates (a
 * stand-in, painted the same way), so every player is drawn in one style; the regular game's sprite recoloured to the
 * club's kit only when the save's sprites are absent; nothing.
 *
 * ONE STYLE, ONE SIZE SYSTEM. Two looks, three sizes (`size`: s = 1x, m = 2x, l = 3x):
 *   figure  the whole player in a 64 x 64 box (s 64 px, m 128, l 192), feet on the box's baseline (row 59). The NFL
 *           sprite fills it; the regular fallback is his full-body on-field sprite at three times the unit (it is
 *           16 px tall to the NFL's 51), never a portrait, so both styles stand the same height side by side.
 *   bust    head and shoulders in a 32 x 36 box (s 32 x 36, m 64 x 72, l 96 x 108): the NFL sprite cropped at the same
 *           rows for everyone, or the regular portrait. Only where every player in the view is a bust.
 *   Sizes in use: s for list rows, search, slabs, the formation and team photos; m for banners, Hall of Fame busts,
 *   game cards and the Deep Dive on a phone; l for the Deep Dive hero and the player card stage.
 *
 * JERSEY NUMBER: a regular-game figure wears his card number on the chest (utils/jerseys.ts useFigureNumber; gameSpriteArt.ts
 * numberLayer): the club's number colour, solid 4 x 7 digits, on jersey pixels only. A player with no number shows none.
 * The NFL save's sprites carry the numbers the game drew.
 *
 * `action` picks a pose with meaning (gameSprites.ts SpriteAction); the regular game's celebrate, run and stiff arm
 * animate, nothing cycles at random, and reduced motion shows the first frame.
 */
export type SpriteSize = 's' | 'm' | 'l';
export const SPRITE_UNIT: Record<SpriteSize, number> = { s: 1, m: 2, l: 3 };

export interface GameSpriteProps {
  player: FaceSubject & { team?: string; bannerTeam?: string };
  /** Club whose kit he wears (default: his banner club); his current club is used only when that is unknown */
  team?: string;
  kind?: 'figure' | 'bust' | 'helmet' | 'face' | 'body';
  size?: SpriteSize;
  action?: SpriteAction;
  /** A real NFL legend: his save sprite, for the arcade games only (never league pages or the Collection) */
  legend?: boolean;
  /**
   * Face the other way (the right side of a head-to-head, a duel). Never mirror a figure with CSS: the number on his chest
   * would read backwards. The figure is flipped here and his number drawn the right way round.
   */
  flip?: boolean;
  /** A small tag when the kit isn't his club's (an unpainted neutral kit, another club's kit) */
  showKit?: boolean;
  /**
   * Press and hold the sprite for his quick look (components/peek): it carries his data-player-key and
   * data-peek-through, so the quick look finds him under the finger while taps still fall through to whatever is under
   * the sprite (a story's cover, a card). Only where the sprite stands for one league player outside the games.
   */
  peek?: boolean;
  /** Name toast on hover / focus (components/hovername). Default: on for m and l sprites; pass true for a small one standing in a scene, false to opt out. */
  hoverName?: boolean;
  /** On screen for sure (the screensaver's full-screen scenes): load now, no viewport wait or lazy image */
  eager?: boolean;
  className?: string;
  style?: CSSProperties;
  // ---- v1 props, still read (other pages use them): kind 'face' = bust, 'body' = figure; pose → action; scale /
  // nflScale → size; animate and fps are ignored (poses carry meaning now) ----
  /** @deprecated use action */
  pose?: BodyPose;
  /** @deprecated use size */
  scale?: number;
  /** @deprecated use size */
  nflScale?: number;
  /** @deprecated */
  animate?: boolean;
  /** @deprecated */
  fps?: number;
  /** @deprecated */
  withBody?: boolean;
}

const LEGACY_ACTION: Partial<Record<BodyPose, SpriteAction>> = { celebrate: 'celebrate', run: 'run', jump: 'run', dive: 'run', stiffarm: 'stiffarm' };
const sizeOf = (n: number | undefined): SpriteSize | undefined => (n === undefined ? undefined : n <= 1 ? 's' : n === 2 ? 'm' : 'l');

/** The NFL sprite's head and shoulders: 32 x 36 from row 6, centred on his centre line (the body spans y 8-58). */
const BUST = SPRITE_BUST;
/**
 * Every figure is centred on its own centre line (the middle of his legs: index anchors for the NFL sprites, measured
 * per frame for the regular ones), not on its canvas, and stands with the bottom of his feet on row BASELINE of the
 * 64-unit box, so every sprite sits centred in its slot at every size.
 */
const BASELINE = SPRITE_BASELINE;

const useTicker = (on: boolean, fps: number) => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!on || reducedMotion()) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 1000 / fps);
    return () => window.clearInterval(id);
  }, [on, fps]);
  return tick;
};

/**
 * The NFL sprite as drawn: painted into his club's kit when it is the neutral one, and reshaped to his body roll
 * (config/bodyTypes.ts) pixel for pixel (gameKitPaint.ts processSprite, cached per file x club x body). Null until
 * ready; the plain file when there is nothing to do.
 */
const useProcessed = (src: string | undefined, paint: string | undefined, rows: number, cols: number, cx: number, foot: number, near = true, number?: number, numberClub?: string, flip?: boolean): string | null => {
  const [out, setOut] = useState<{ key: string; url: string } | null>(null);
  // a failed load (a dropped request, a network blip, a decode error) tries again, a little later each time
  const [attempt, setAttempt] = useState(0);
  const plain = !!src && !paint && !rows && !cols && number === undefined && !flip;
  const key = src && !plain ? `${src}|${paint ?? ''}|${rows},${cols}|${cx},${foot}|${number ?? ''}|${number !== undefined ? numberClub ?? '' : ''}|${flip ? 'f' : ''}` : '';
  useEffect(() => {
    // not near the screen yet (a long list, a collapsed panel): its files are not asked for until it is
    if (!key || !near) return;
    let live = true;
    let release: (() => void) | undefined;
    let retry = 0;
    import('@/utils/gameKitPaint')
      .then((m) => {
        if (!live) return undefined;
        const h = m.processSpriteHeld(src!, { paint, rows, cols, cx, foot, number, numberClub, flip });
        release = h.release;
        return h.promise;
      })
      .then((url) => live && url && setOut({ key, url }))
      .catch(() => {
        if (live && attempt < 6) retry = window.setTimeout(() => live && setAttempt((a) => a + 1), 800 * (attempt + 1));
      });
    return () => {
      live = false;
      window.clearTimeout(retry);
      release?.();
    };
  }, [key, near, src, paint, rows, cols, cx, foot, attempt, number, numberClub, flip]);
  if (plain) return src;
  return out && out.key === key ? out.url : null;
};

/*
 * Sprite images are lazy: a page like Stats holds hundreds, and loading them all at mount queued the phone's network
 * (and the next tab's code) behind them.
 */
const px = (extra?: CSSProperties): CSSProperties => ({ imageRendering: 'pixelated', ...extra });

const GameSprite = (props: GameSpriteProps) => {
  const { player, team, legend = false, showKit = false, peek = false, flip = false, className, style } = props;
  const kind = props.kind === 'face' ? 'bust' : props.kind === 'body' || !props.kind ? 'figure' : props.kind;
  const size: SpriteSize = props.size ?? (kind === 'bust' ? sizeOf(props.scale) : sizeOf(props.nflScale ?? props.scale)) ?? 'm';
  const action: SpriteAction = props.action ?? (props.pose ? LEGACY_ACTION[props.pose] ?? 'idle' : 'idle');
  const sprites = useGameSprites();
  const number = useFigureNumber(kind === 'figure' ? player : undefined, legend);
  const club = team ?? bannerTeamOf(player);
  const { name, position, spriteSkin, gameFace } = player;
  const current = player.team;
  const u = SPRITE_UNIT[size];

  const nfl = useMemo(
    () => {
      if (kind === 'helmet') return null;
      const locked = (sprites?.looks ?? sprites?.regular?.skins)?.[name]?.skin;
      const tone = typeof locked === 'string' ? locked : spriteSkin;
      // playstyle: a figure standing idle holds his role's pose (bodyTypes.ts rolePose); busts stand
      const role = kind === 'figure' ? rolePose(position) : 1;
      return nflSpriteFor(sprites?.nfl ?? null, `${position ?? ''}:${name}`, club, current, kind === 'bust' ? 'idle' : action, legend, tone, role);
    },
    [sprites, kind, position, name, club, current, action, legend, spriteSkin],
  );
  // his body (bodyTypes.ts): the stable roll for his position, or his locked look (sprites.json)
  const body = useMemo(
    () => bodyFor(`${position ?? ''}:${name}`, (sprites?.looks ?? sprites?.regular?.skins)?.[name]),
    [sprites, position, name],
  );
  const [boxRef, nearSeen] = useNearViewport();
  const near = !!props.eager || nearSeen;
  const shaped = useProcessed(nfl?.src, nfl?.paint, nfl ? body.rows : 0, nfl ? body.cols : 0, nfl?.cx ?? 31.5, nfl?.foot ?? 58, near, kind === 'figure' ? number : undefined, findNFLTeam(club || current)?.name ?? '', kind === 'figure' ? flip : false);
  // the sprite index is still loading: his box stands with its placeholder rather than collapsing
  const indexLoading = useSpritesLoading();
  const [loadedSrc, setLoadedSrc] = useState('');
  const onImg = (src: string) => (el: HTMLImageElement | null) => {
    if (el?.complete && el.naturalWidth) setLoadedSrc(src);
  };

  const regular = useMemo(() => {
    const r = sprites?.regular;
    if (!r || nfl || legend) return [];
    const face = faceFor({ name, position, spriteSkin, gameFace }, r.skins);
    if (kind === 'helmet') return [r.art.helmetImage(r, club)];
    if (kind === 'bust') return [r.art.facePortrait(r, face, club)];
    const frames = r.art.bodyFrames(r, face, club, REGULAR_POSE[action], number, flip);
    return action === 'idle' ? frames.slice(0, 1) : frames;
  }, [sprites, nfl, legend, kind, club, action, name, position, spriteSkin, gameFace, number, flip]);

  // off screen (a long list, a scrolled-away scene) the frames stop: no re-render per tick for figures nobody sees
  const tick = useTicker(regular.length > 1 && near, action === 'run' ? 10 : 6);
  const peekKey = peek && !legend && position && name ? `${position}:${name}` : undefined;
  const cls = cn('game-sprite pointer-events-none relative inline-block shrink-0 select-none', className);
  const hoverOn = (props.hoverName ?? size !== 's') && kind !== 'helmet' && !!name;
  const hoverAttrs = hoverOn ? { 'data-hover-name': name, 'data-hover-pos': position ?? '', 'data-hover-club': club ?? '' } : {};
  const peekAttrs = { ...(peekKey ? { 'data-player-key': peekKey, 'data-peek-through': '' } : {}), ...hoverAttrs };

  // a figure from the NFL save, a bust or a helmet faces the other way as a whole; a regular figure flips its own pixels
  // (its number is a separate layer that stays the right way round)
  const mirror: CSSProperties | undefined = flip ? { transform: 'scaleX(-1)' } : undefined;
  // a real-sprite figure is flipped in its pixels (useProcessed), with his number drawn after, so it never needs the CSS mirror
  const figureMirror = kind === 'figure' ? undefined : mirror;
  const cxs = nfl ? (flip && kind === 'figure' ? 63 - nfl.cx : nfl.cx) : 0;

  const kitTag = (() => {
    if (!showKit || !nfl) return null;
    if (nfl.kit === 'neutral') return 'Away';
    const want = findNFLTeam(club || current)?.id;
    const drawn = findNFLTeam(nfl.kit);
    return want && drawn && drawn.id !== want ? `${drawn.abbreviation} kit` : null;
  })();
  const tag = kitTag ? (
    <span className="absolute bottom-0 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-sm bg-black/80 px-1 font-pixel text-[7px] uppercase leading-[11px] text-white">{kitTag}</span>
  ) : null;

  if (nfl) {
    const src = shaped;
    if (kind === 'bust') {
      return (
        <span ref={boxRef} aria-hidden="true" {...peekAttrs} className={cn(cls, 'overflow-hidden')} style={{ width: BUST.w * u, height: BUST.h * u, ...mirror, ...style }}>
          {!(src && loadedSrc === src) && <SpritePlaceholder bust still={!near} />}
          {src && (
            <img
              ref={onImg(src)}
              onLoad={() => setLoadedSrc(src)}
              src={src}
              alt=""
              loading={props.eager ? 'eager' : 'lazy'}
              decoding="async"
              draggable={false}
              className="absolute max-w-none"
              // a taller body lifts the head by its extra rows: the crop follows the head
              style={px({ width: 64 * u, height: 64 * u, left: -Math.round((nfl.cx - BUST.w / 2) * u), top: -(BUST.y - body.rows) * u })}
            />
          )}
        </span>
      );
    }
    return (
      <span ref={boxRef} aria-hidden="true" data-unit={u} {...peekAttrs} className={cls} style={{ width: 64 * u, height: 64 * u, ...figureMirror, ...style }}>
        {!(src && loadedSrc === src) && <SpritePlaceholder still={!near} />}
        {src && (
          <img
            ref={onImg(src)}
            onLoad={() => setLoadedSrc(src)}
            src={src}
            alt=""
            loading={props.eager ? 'eager' : 'lazy'}
            decoding="async"
            draggable={false}
            className="absolute max-w-none transition-opacity duration-150 ease-out"
            // centred on his legs and stood on the baseline, not on the canvas
            style={px({ width: 64 * u, height: 64 * u, left: Math.round((32 - cxs) * u), top: (BASELINE - 1 - nfl.foot) * u, opacity: loadedSrc === src ? 1 : 0 })}
          />
        )}
        {tag}
      </span>
    );
  }

  if (!regular.length) {
    // no sprite yet, and one may still come: hold his box (helmets and legends draw nothing)
    if (!indexLoading || kind === 'helmet' || legend) return null;
    return kind === 'bust' ? (
      <span ref={boxRef} aria-hidden="true" {...peekAttrs} className={cn(cls, 'overflow-hidden')} style={{ width: BUST.w * u, height: BUST.h * u, ...mirror, ...style }}>
        <SpritePlaceholder bust still={!near} />
      </span>
    ) : (
      <span ref={boxRef} aria-hidden="true" data-unit={u} {...peekAttrs} className={cls} style={{ width: 64 * u, height: 64 * u, ...mirror, ...style }}>
        <SpritePlaceholder still={!near} />
      </span>
    );
  }
  const img = regular[tick % regular.length];
  if (kind === 'figure') {
    const s = 3 * u;
    const place = { width: img.w * s, height: img.h * s, left: Math.round(32 * u - (img.cx ?? img.w / 2) * s), top: BASELINE * u - ((img.foot ?? img.h - 1) + 1) * s };
    return (
      <span aria-hidden="true" data-unit={u} {...peekAttrs} className={cls} style={{ width: 64 * u, height: 64 * u, ...style }}>
        <img
          src={img.src}
          alt=""
          draggable={false}
          className="absolute max-w-none"
          style={px({ ...place, ...(flip ? { transform: 'scaleX(-1)' } : null) })}
        />
        {/* his number: its own layer over the chest, never mirrored, so it reads left to right facing either way */}
        {img.num && <img src={img.num} alt="" draggable={false} className="absolute max-w-none" data-jersey-number={number} style={px(place)} />}
      </span>
    );
  }
  return (
    <span aria-hidden="true" {...peekAttrs} className={cls} style={{ width: img.w * u, height: img.h * u, ...mirror, ...style }}>
      <img src={img.src} alt="" draggable={false} className="absolute left-0 top-0 max-w-none" style={px({ width: img.w * u, height: img.h * u })} />
    </span>
  );
};

export default GameSprite;
