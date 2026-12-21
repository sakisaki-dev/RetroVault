import type { Player } from '@/types/player';
import { playerKey } from '@/config/ovr';
import type { CareerSeasonsFile } from '@/utils/careerSeasons';
import type { Schedule } from '@/utils/schedule';

/*
 * The data behind three real-data scenes (ported from the NFL edition's eightData.ts, adapted to what a Retro Bowl
 * save has): Two-minute drill (one-score finishes from the weekly league scores, schedule.json), Milestone watch
 * (an active player's next round career mark, from his card's career totals) and Old vs new (a retired legend against
 * an active player at the same position, career lines side by side). Rules over files the site already has.
 */

const pick = <T,>(xs: T[], n: number): T[] => {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
};

/* ---- two-minute drill ---- */
export interface TwoMinData { season: string; week: string; away: string; home: string; awayScore: number; homeScore: number; roll: number }

/** One-score finishes: a field goal or less (margin 1 to 3) in the league's last five seasons, the owner's playoff nail-biters (within a score) too */
export const twoMinScenes = (schedule: Schedule | null): TwoMinData[] => {
  if (!schedule) return [];
  const seasons = Object.values(schedule.seasons ?? {}).sort((a, b) => Number(b.season.slice(1)) - Number(a.season.slice(1))).slice(0, 5);
  const out: TwoMinData[] = [];
  for (const s of seasons) {
    for (const g of s.games ?? []) {
      const margin = Math.abs(g.awayScore - g.homeScore);
      if (margin >= 1 && margin <= 3) out.push({ season: s.season, week: `Week ${g.week}`, away: g.away, home: g.home, awayScore: g.awayScore, homeScore: g.homeScore, roll: 0.1 });
    }
    for (const g of s.coachGames ?? []) {
      if (!g.playoff || g.for == null || g.against == null || g.opp == null) continue;
      const margin = Math.abs(g.for - g.against);
      if (margin < 1 || margin > 7) continue;
      const mine = g.site === 'away';
      out.push({ season: s.season, week: g.round, away: mine ? s.coachTeam : g.opp, home: mine ? g.opp : s.coachTeam, awayScore: mine ? g.for : g.against, homeScore: mine ? g.against : g.for, roll: 0.9 });
    }
  }
  return pick(out, 4);
};

/* ---- milestone watch ---- */
export interface MilestoneData { player: Player; label: string; unit: string; have: number; mark: number; perGame: number; games: number; roll: number }
type Num = number | undefined;
const n = (v: Num) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const STATS = (p: Player): { label: string; unit: string; v: number | null }[] => {
  const x = p as unknown as Record<string, Num>;
  switch (p.position) {
    case 'QB': return [{ label: 'Passing yards', unit: 'yards', v: n(x.passYds) }, { label: 'Passing TDs', unit: 'TD passes', v: n(x.passTD) }, { label: 'Rushing yards', unit: 'yards', v: n(x.rushYds) }];
    case 'RB': return [{ label: 'Rushing yards', unit: 'yards', v: n(x.rushYds) }, { label: 'Rushing TDs', unit: 'TDs', v: n(x.rushTD) }, { label: 'Receiving yards', unit: 'yards', v: n(x.recYds) }];
    case 'WR': case 'TE': return [{ label: 'Receiving yards', unit: 'yards', v: n(x.recYds) }, { label: 'Catches', unit: 'catches', v: n(x.receptions) }, { label: 'Receiving TDs', unit: 'TDs', v: n(x.recTD) }];
    case 'OL': return [];
    default: return [{ label: 'Sacks', unit: 'sacks', v: n(x.sacks) }, { label: 'Interceptions', unit: 'picks', v: n(x.interceptions) }, { label: 'Tackles', unit: 'tackles', v: n(x.tackles) }];
  }
};
const nextMark = (v: number, label: string): number => {
  const yards = /yards/i.test(label);
  const step = yards ? (v >= 10000 ? 5000 : 1000) : v < 100 ? 10 : v < 500 ? 50 : v < 2000 ? 100 : 500;
  return (Math.floor(v / step) + 1) * step;
};

/** Active players within two seasons of games (at his career pace) of a round number; the best-known first, one line each */
export const milestoneScenes = (players: Player[]): MilestoneData[] => {
  const out: (MilestoneData & { w: number })[] = [];
  for (const p of players) {
    if (p.status !== 'Active' || !(p.games >= 40)) continue;
    for (const s of STATS(p)) {
      if (s.v == null || s.v < 30) continue;
      const mark = nextMark(s.v, s.label);
      const perGame = s.v / p.games;
      const games = Math.ceil((mark - s.v) / perGame);
      if (perGame > 0 && games >= 1 && games <= 34) out.push({ player: p, label: s.label, unit: s.unit, have: s.v, mark, perGame, games, roll: Math.random(), w: p.careerLegacy });
    }
  }
  const seen = new Set<string>();
  const top = out.sort((a, b) => b.w - a.w).filter((m) => (seen.has(playerKey(m.player)) ? false : seen.add(playerKey(m.player)))).slice(0, 14);
  return pick(top, 4);
};

/* ---- old vs new ---- */
export interface OldNewData { old: Player; neu: Player; oldSpan: string; neuSpan: string; pos: string; roll: number }

/** His first and last season with a changing career line (the file keeps his final totals on every later row) */
const span = (file: CareerSeasonsFile | null, p: Player): { from: number; to: number } | null => {
  const e = file?.players[playerKey(p)];
  if (!e || !file) return null;
  const start = file.seasons.indexOf(e.from);
  if (start < 0) return null;
  const key = (r: (typeof e.rows)[number]) => (r ? JSON.stringify(r.slice(5, -1)) : '');
  let last = -1;
  for (let i = 0; i < e.rows.length && e.rows[i]; i++) if (i === 0 || key(e.rows[i]) !== key(e.rows[i - 1])) last = i;
  const to = file.seasons[start + last];
  return last >= 0 && to != null ? { from: e.from, to } : null;
};
const spanText = (file: CareerSeasonsFile | null, p: Player): string => {
  const s = span(file, p);
  // the stat file starts at its first season: an earlier career is shown as running through its last year, not as starting then
  return s ? (s.from === file?.seasons[0] ? `through Y${s.to}` : s.from === s.to ? `Y${s.from}` : `Y${s.from}–${s.to}`) : '';
};

/** Per position, one of the best retired players against one of the best active: `players` arrive sorted by Career Legacy */
export const oldNewScenes = (players: Player[], file: CareerSeasonsFile | null): OldNewData[] => {
  const out: OldNewData[] = [];
  for (const pos of pick(['QB', 'RB', 'WR', 'TE', 'DL', 'LB', 'DB', 'OL'], 8)) {
    const at = players.filter((p) => p.position === pos);
    const olds = at.filter((p) => p.status === 'Retired' && span(file, p)).slice(0, 8);
    const news = at.filter((p) => p.status === 'Active' && span(file, p)).slice(0, 6);
    if (!olds.length || !news.length) continue;
    const old = pick(olds, 1)[0];
    const neu = pick(news, 1)[0];
    out.push({ old, neu, oldSpan: spanText(file, old), neuSpan: spanText(file, neu), pos, roll: Math.random() });
    if (out.length >= 3) break;
  }
  return out;
};
