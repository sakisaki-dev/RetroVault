import type { Player, Position } from '@/types/player';
import { isHallOfFamer } from '@/config/stats';
import { firstAndLast } from '@/utils/displayName';
import { findNFLTeam } from '@/utils/nflTeams';
import { bannerTeamOf, getStints, normalizeName, type IndexedExtras } from '@/utils/playerExtras';
import { playerKey } from '@/config/ovr';
import type { Bank, BankRow } from './puzzle';

/**
 * Four Downs' category bank for the Retro Bowl edition: every group is a rule over the league data (the career lines,
 * awards, rings, Hall of Fame, nicknames, reconstructed club stints and signature clubs), never written by hand.
 * The NFL edition reads a bank built from its draft, college and birthday files; none of those exist here, so those
 * families are simply absent. Real NFL legends are never in the bank.
 *
 * A bank row is [family, label, difficulty 0..1, members]; `fame` is each player's career-legacy percentile (0..100).
 */

const POS_NAME: Record<Position, string> = {
  QB: 'Quarterbacks',
  RB: 'Running backs',
  WR: 'Wide receivers',
  TE: 'Tight ends',
  OL: 'Offensive linemen',
  LB: 'Linebackers',
  DB: 'Defensive backs',
  DL: 'Defensive linemen',
};
const DEF: Position[] = ['LB', 'DB', 'DL'];

/** Career fields worth a threshold group: [label, field, positions] */
const CAREER: [string, string, Position[]][] = [
  ['career passing yards', 'passYds', ['QB']],
  ['career passing TDs', 'passTD', ['QB']],
  ['career rushing yards', 'rushYds', ['QB', 'RB']],
  ['career rushing TDs', 'rushTD', ['QB', 'RB']],
  ['career receiving yards', 'recYds', ['RB', 'WR', 'TE']],
  ['career receiving TDs', 'recTD', ['RB', 'WR', 'TE']],
  ['career catches', 'receptions', ['RB', 'WR', 'TE']],
  ['career tackles', 'tackles', DEF],
  ['career sacks', 'sacks', DEF],
  ['career interceptions', 'interceptions', DEF],
  ['career games', 'games', ['QB', 'RB', 'WR', 'TE', 'OL', 'LB', 'DB', 'DL']],
];

const num = (p: Player, f: string) => {
  const v = (p as unknown as Record<string, unknown>)[f];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
};
const fmt = (n: number) => n.toLocaleString('en-US');
const MIN = 4;
const SMALL = 4; // a category needs this many players in the pool

/** Round thresholds 1, 2, 2.5, 5 x 10^k */
const steps = (max: number): number[] => {
  const out: number[] = [];
  for (let k = 0; Math.pow(10, k) <= max; k++) for (const m of [1, 2, 2.5, 5]) out.push(m * Math.pow(10, k));
  return out.filter((t) => t >= 5 && t <= max);
};

/** Base difficulty by family (0 easy .. 1 hard); the bank adds how unfamiliar the members are */
const BASE: Record<string, number> = {
  pos: 0.06, award: 0.14, rings: 0.18, hof: 0.14, career: 0.22, known: 0.28, oneclub: 0.3, pair: 0.34, journey: 0.34,
  mates: 0.36, nickname: 0.34, first: 0.4, last: 0.43, initials: 0.34, suffix: 0.36, family: 0.42,
};

export interface BankContext {
  extras: IndexedExtras;
}

export const buildBank = (players: Player[], ctx: BankContext): Bank => {
  const league = players.filter((p) => !p.isRealLegend);
  const keys = league.map((p) => playerKey(p));
  // fame: career-legacy percentile in the league pool
  const order = league.map((p, i) => [num(p, 'careerLegacy'), i] as const).sort((a, b) => a[0] - b[0]);
  const fame: number[] = new Array(league.length).fill(0);
  order.forEach(([, i], r) => (fame[i] = Math.round((r / Math.max(1, league.length - 1)) * 1000) / 10));

  const raw: { family: string; label: string; members: number[] }[] = [];
  const add = (family: string, label: string, members: number[]) => {
    if (members.length >= SMALL) raw.push({ family, label, members });
  };
  const where = (test: (p: Player) => boolean) => league.map((p, i) => (test(p) ? i : -1)).filter((i) => i >= 0);

  // positions
  (Object.keys(POS_NAME) as Position[]).forEach((pos) => add('pos', POS_NAME[pos], where((p) => p.position === pos)));

  // honours
  add('award', 'League MVPs', where((p) => p.mvp > 0));
  add('award', 'Offensive Players of the Year', where((p) => p.opoy > 0 && !DEF.includes(p.position)));
  add('award', 'Defensive Players of the Year', where((p) => p.opoy > 0 && DEF.includes(p.position)));
  add('award', 'Super Bowl MVPs', where((p) => p.sbmvp > 0));
  add('award', 'Rookies of the Year', where((p) => p.roty > 0));
  add('award', 'Won two or more MVPs', where((p) => p.mvp >= 2));
  add('rings', 'Won a Super Bowl', where((p) => p.rings >= 1));
  [2, 3, 5].forEach((n) => add('rings', `${n} or more rings`, where((p) => p.rings >= n)));
  add('hof', 'Hall of Famers', where((p) => isHallOfFamer(p)));

  // career marks (thresholds that leave between 5 and 60 players)
  CAREER.forEach(([label, field, pos]) => {
    const pool = league.filter((p) => pos.includes(p.position));
    const max = Math.max(0, ...pool.map((p) => num(p, field)));
    steps(max).forEach((t) => {
      const m = where((p) => pos.includes(p.position) && num(p, field) >= t);
      if (m.length >= 5 && m.length <= 60) add('career', `${fmt(t)}+ ${label}`, m);
    });
  });

  // clubs (the reconstructed stints, else his one club)
  const clubsOf = league.map((p) => {
    const st = getStints(ctx.extras, p.name)?.stints ?? [];
    const names = st.map((s) => findNFLTeam(s.team)?.name).filter((n): n is string => !!n);
    const fallback = findNFLTeam(p.team)?.name;
    return [...new Set(names.length ? names : fallback ? [fallback] : [])];
  });
  const pairs = new Map<string, number[]>();
  clubsOf.forEach((cs, i) => {
    const sorted = [...cs].sort();
    for (let a = 0; a < sorted.length; a++) for (let b = a + 1; b < sorted.length; b++) (pairs.get(`${sorted[a]}|${sorted[b]}`) ?? pairs.set(`${sorted[a]}|${sorted[b]}`, []).get(`${sorted[a]}|${sorted[b]}`)!).push(i);
  });
  pairs.forEach((m, k) => {
    const [a, b] = k.split('|');
    add('pair', `Played for the ${a} and the ${b}`, m);
  });
  const clubNames = [...new Set(clubsOf.flat())].sort();
  clubNames.forEach((c) => {
    add('oneclub', `One-club career: ${c}`, clubsOf.map((cs, i) => (cs.length === 1 && cs[0] === c && num(league[i], 'games') >= 60 ? i : -1)).filter((i) => i >= 0));
  });
  [3, 4].forEach((n) => add('journey', `Played for ${n} or more clubs`, clubsOf.map((cs, i) => (cs.length >= n ? i : -1)).filter((i) => i >= 0)));
  clubNames.forEach((c) => add('known', `Best known with the ${c}`, where((p) => findNFLTeam(bannerTeamOf(p))?.name === c)));

  // teammates of a star (2+ seasons on the same club)
  const spans = league.map((p) => {
    const sp = getStints(ctx.extras, p.name);
    return sp && !sp.approx ? sp.stints.map((s) => ({ club: findNFLTeam(s.team)?.name ?? s.team, from: s.from, to: s.to })) : [];
  });
  const overlap = (a: (typeof spans)[number], b: (typeof spans)[number]) => {
    let seasons = 0;
    for (const x of a) for (const y of b) if (x.club === y.club) seasons += Math.max(0, Math.min(x.to, y.to) - Math.max(x.from, y.from) + 1);
    return seasons;
  };
  fame
    .map((f, i) => [f, i] as const)
    .sort((a, b) => b[0] - a[0])
    .slice(0, 70)
    .forEach(([, s]) => {
      if (!spans[s].length) return;
      const m = league.map((_, i) => (i !== s && spans[i].length && overlap(spans[s], spans[i]) >= 2 ? i : -1)).filter((i) => i >= 0);
      if (m.length >= 5 && m.length <= 80) add('mates', `Teammates of ${league[s].name} (2+ seasons)`, m);
    });

  // names and tags
  const byFirst = new Map<string, number[]>();
  const byLast = new Map<string, number[]>();
  league.forEach((p, i) => {
    const { first, last } = firstAndLast(p.name);
    if (first) (byFirst.get(first) ?? byFirst.set(first, []).get(first)!).push(i);
    if (last) (byLast.get(last) ?? byLast.set(last, []).get(last)!).push(i);
  });
  byFirst.forEach((m, f) => add('first', `First name ${f}`, m));
  byLast.forEach((m, l) => add('last', `Last name ${l}`, m));
  add('initials', 'Goes by his initials', where((p) => /^([A-Z]\.){1,3}\s?[A-Z]/.test(p.name)));
  add('suffix', 'Jr., II, III or IV in his name', where((p) => /\b(Jr\.?|Sr\.?|II|III|IV)\b/.test(p.name)));
  add('nickname', 'Has a nickname', where((p) => !!p.nickname));
  const kin = (p: Player) => !!ctx.extras.family[normalizeName(p.name)];
  add('family', 'Has family in the league', where(kin));

  const rows: BankRow[] = raw.map((r) => {
    const mean = r.members.reduce((s, i) => s + fame[i], 0) / r.members.length;
    const d = Math.min(0.95, (BASE[r.family] ?? 0.4) + 0.3 * (1 - mean / 100));
    return [r.family, r.label, Math.round(d * 1000) / 1000, r.members];
  });
  return { players: keys, fame, cats: rows };
};

export const keyIndex = (bank: Bank) => new Map(bank.players.map((k, i) => [k, i]));
