import { openPlayerCard } from '@/utils/playerCardLink';
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { openGame } from '@/components/game/GameSheet';
import { Film, Star, Flame, Gauge, Medal, Swords, Target, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Player } from '@/types/player';
import GameSprite, { type SpriteSize } from '@/components/GameSprite';
import TeamLogo from '@/components/timeline/TeamLogo';
import { findNFLTeam } from '@/utils/nflTeams';
import { useGameSprites } from '@/utils/gameSprites';
import type { SeasonView } from '@/utils/seasonLive';
import type { PlayerLookup } from './LivePanels';
import { BOARD_BG, LampGrid, color, lampText } from './seasonGamesUi';
import { SectionTitle } from './SeasonGames';
import { useFieldArt } from '@/components/teamlab/fieldArt';
import { useLeague } from '@/context/LeagueContext';
import { useCurrentClub } from '@/utils/club';
import { normalizeName } from '@/utils/playerExtras';
import { stripSuffix } from '@/utils/nameSuffix';
import { keyOfPlayer } from '@/utils/playerSearch';
import { peekKeyProps } from '@/components/peek/peekProps';
import { Reveal, stag } from '@/components/motion/Reveal';
import './nflPodium.css';
import './sx.css';
import { ArcadeToggle, clubVars } from '@/components/arcade';
import { displayName } from '@/utils/displayName';

/**
 * NFL Season page extras: each game's star performer (public/data/league/stars/<year>.json, scripts/nfl/game_stars.py,
 * lazy per season), highlight cards, the stat-leader and projected-award podiums, playoff seeds and clinch tags.
 */

/** the sprite index's position group (utils/spriteKey.ts): cap lists speak IDL / ED / LT / LG / CB / S too */
export const sitePos = (p: string) => p;
/** POS:Name -> [position, name] */
export const splitKey = (key: string): [string, string] => {
  const i = key.indexOf(':');
  return [key.slice(0, i), key.slice(i + 1)];
};

/**
 * A player's game sprite in his club's kit. Anyone gets one: a player the site has no card for (retired before the
 * roster's first season, say) is drawn from the stand-in looks the sprite resolver assigns by name, so the logo is only
 * the fallback where the sprite art is not in the build at all (the public site).
 */
export const StarSprite = ({ name, pos, team, size = 'm', kind = 'figure', celebrate, season }: { name: string; pos: string; team: string; size?: SpriteSize; kind?: 'figure' | 'bust'; celebrate?: boolean; season?: number }) => {
  const sprites = useGameSprites();
  if (!sprites) return <TeamLogo team={team} decorative className={size === 's' ? 'h-8 w-8' : 'h-14 w-14'} />;
  return <GameSprite player={{ name, position: sitePos(pos) as never, team, bannerTeam: team }} team={team} kind={kind} size={size} action={celebrate ? 'celebrate' : undefined} />;
};

const abbrOf = (season: SeasonView, name: string) => season.table.find((r) => r.team === name)?.abbr ?? findNFLTeam(name)?.abbreviation ?? name;
/* ---------------- Clickable players ---------------- */

/** Name (+ position) → the site's player key, for names that come from game lines or Wikipedia award lists. */
let finder: { source: unknown; version: number; find: (name: string, pos?: string) => string | null } | null = null;
const useKeyFinder = () => {
  const { getAllPlayers, dataVersion } = useLeague();
  return useMemo(() => {
    // every PlayerHit mounts this: one map per league load, not one per figure (dozens on the Season page)
    if (finder && finder.source === getAllPlayers && finder.version === dataVersion) return finder.find;
    const by = new Map<string, Player[]>();
    const all = getAllPlayers();
    const full = all.map((p) => normalizeName(p.name.replace(/\s*\(.*\)$/, '')));
    const exact = new Set(full);
    all.forEach((p, i) => {
      const l = by.get(full[i]);
      if (l) l.push(p);
      else by.set(full[i], [p]);
    });
    // game lines and award lists drop the suffix ("James Cook" for "James Cook III"): an exact name still wins
    all.forEach((p, i) => {
      const bare = normalizeName(stripSuffix(p.name.replace(/\s*\(.*\)$/, '')));
      if (bare === full[i] || exact.has(bare)) return;
      const l = by.get(bare);
      if (l) l.push(p);
      else by.set(bare, [p]);
    });
    const find = (name: string, pos?: string): string | null => {
      const list = by.get(normalizeName(name)) ?? by.get(normalizeName(stripSuffix(name))) ?? [];
      if (!list.length) return null;
      const want = pos ? sitePos(pos) : null;
      const hit = (want && list.find((p) => p.position === want)) || list.reduce((a, b) => ((b.games ?? 0) > (a.games ?? 0) ? b : a));
      return keyOfPlayer(hit);
    };
    if (all.length) finder = { source: getAllPlayers, version: dataVersion, find };
    return find;
    // dataVersion: a new league load is a new player list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getAllPlayers, dataVersion]);
};

/**
 * A player figure that opens his player card on tap (owner: never the Deep Dive straight away) and the quick look on hold (owner: "the players are not clickable").
 * A name the roster doesn't have (a pre-1999 star) stays a plain figure.
 */
export const PlayerHit = ({ name, pos, playerKey, className, style, children, label }: { name: string; pos?: string; playerKey?: string | null; className?: string; style?: CSSProperties; children: ReactNode; label?: string }) => {
  const find = useKeyFinder();
  const key = playerKey ?? find(name, pos);
  if (!key) return <div className={className} style={style}>{children}</div>;
  return (
    <button
      type="button"
      {...peekKeyProps(key)}
      aria-label={label ?? `Open ${name}'s card`}
      onClick={() => openPlayerCard(key)}
      style={style}
      className={cn('cursor-pointer text-left transition-[filter,transform] hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[hsl(var(--gold))] active:scale-[0.98]', className)}
    >
      {children}
    </button>
  );
};

/* ---------------- Highlight reel ---------------- */

type GameRef = NonNullable<SeasonView['upset']>;
export const HighlightReel = ({ season }: { season: SeasonView }) => {
    const l = season.league;
  const items: { key: string; kicker: string; icon: typeof Zap; g: GameRef; caption?: string }[] = [];
  if (season.upset) items.push({ key: 'upset', kicker: 'Upset of the year', icon: Zap, g: season.upset, caption: `${season.upset.winner} (${season.upset.winnerRecord}) beat ${season.upset.loser} (${season.upset.loserRecord}) by ${season.upset.margin}` });
  if (season.blowout) items.push({ key: 'blowout', kicker: 'Blowout', icon: Swords, g: season.blowout, caption: `Won by ${season.blowout.margin}` });
  if (season.shootout) items.push({ key: 'shootout', kicker: 'Shootout', icon: Flame, g: season.shootout, caption: `${season.shootout.total} combined points` });
  if (l?.closest) items.push({ key: 'closest', kicker: 'Nail-biter', icon: Target, g: l.closest, caption: `Decided by ${l.closest.margin}` });
  if (l?.fewestInWin) items.push({ key: 'fewest', kicker: 'Defensive slog', icon: Gauge, g: l.fewestInWin, caption: `${l.fewestInWin.winner} won with ${Math.max(l.fewestInWin.awayScore, l.fewestInWin.homeScore)}` });
  if (!items.length) return null;
  return (
    <div className="sx-block">
      <SectionTitle kicker="Games that stood out" glyph={Film}>Highlight reel</SectionTitle>
      <Reveal as="ul" className="sx-games" style={{ listStyle: 'none' }}>
        {items.map(({ key, kicker, icon: Icon, g, caption }, ii) => {
          const aw = abbrOf(season, g.away);
          const hm = abbrOf(season, g.home);
          const win = g.winner;
          const id = `${season.season}_${g.week}_${aw}_${hm}`;
          return (
            <li key={key} className="sx-hl mo-rise" style={{ ...(clubVars(win) as CSSProperties), ...stag(ii, 80) }}>
              <div className="sx-hl__head">
                <span className="flex items-center gap-1.5"><Icon className="h-3.5 w-3.5" aria-hidden /> {kicker}</span>
                <span>Week {g.week}</span>
              </div>
              <div className="sx-hl__body">
                {[{ t: g.away, s: g.awayScore }, { t: g.home, s: g.homeScore }].map((x, i) => (
                  <div key={x.t} className={cn('flex items-center gap-2', i === 1 && 'col-start-3 flex-row-reverse text-right', i === 0 && 'col-start-1')}>
                    <TeamLogo team={x.t} decorative className="h-10 w-10 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className={cn('truncate font-display text-sm font-bold uppercase', x.t !== win && 'text-foreground/60')}>{x.t}</p>
                      <p className={cn('sx-hl__n font-display text-3xl font-bold tabular-nums leading-none', x.t === win ? 'text-[hsl(var(--gold))]' : 'text-foreground/60')}>{x.s}</p>
                    </div>
                  </div>
                ))}
                <span className="col-start-2 row-start-1 font-pixel text-[9px] text-muted-foreground">@</span>
              </div>
              {caption && (
                <p className="flex items-center justify-between gap-2 border-t-2 border-[hsl(var(--line))] px-3 py-1.5 text-[11px] text-muted-foreground">
                  <span>{caption}</span>
                  <button type="button" onClick={() => openGame(id)} className="ax-chip flex-shrink-0">Game</button>
                </p>
              )}
            </li>
          );
        })}
      </Reveal>
    </div>
  );
};

/* ---------------- Podiums ---------------- */

/**
 * The podium's stage (owner: "the background for the widget is a black background, make it more immersive"): a night
 * stadium in the leader's club colours — the game's crowd and stand front painted to his club above, two floodlight
 * beams, a spotlight on the winner's step and the painted turf under the podium (CSS stand-ins in a build without the
 * game art).
 */
export const PodiumStage = ({ team, children, turf = 'night', className, field }: { team: string; children: ReactNode; turf?: 'day' | 'night' | 'snow'; className?: string; field?: boolean }) => {
  const mine = useCurrentClub();
  const art = useFieldArt(team || mine || 'Eagles', turf, false);
  const t = findNFLTeam(team);
  const tint = t ? `hsl(${t.primaryColor})` : 'hsl(var(--gold))';
  return (
    <div className={cn('nsx-stage', className)} style={{ ['--nsx-tint' as string]: tint }}>
      <div className={cn('nsx-stage__crowd', art.crowd && 'nsx-stage__crowd--art')} style={art.crowd ? { backgroundImage: `url(${art.crowd})` } : undefined} aria-hidden="true" />
      {art.stands && <div className="nsx-stage__stands" style={{ backgroundImage: `url(${art.stands})` }} aria-hidden="true" />}
      <span className="nsx-stage__beam nsx-stage__beam--l" aria-hidden="true" />
      <span className="nsx-stage__beam nsx-stage__beam--r" aria-hidden="true" />
      <span className="nsx-stage__spot" aria-hidden="true" />
      <div className={cn('nsx-stage__turf', art.turf && 'nsx-stage__turf--art', field && 'nsx-stage__turf--field')} style={art.turf ? { backgroundImage: `url(${art.turf})` } : undefined} aria-hidden="true" />
      <div className="nsx-stage__content">{children}</div>
    </div>
  );
};

