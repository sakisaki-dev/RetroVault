import type { Position } from '@/types/player';
import { isHallOfFamer } from '@/config/stats';
import { NFL_TEAMS, findNFLTeam } from '@/utils/nflTeams';
import { displayName, firstAndLast } from '@/utils/displayName';
import { getFamilyTies, getStints, normalizeName, bannerTeamOf, type IndexedExtras } from '@/utils/playerExtras';
import { isLegend, playerKey, type GamePlayer } from '../gameUtils';
import { rand as rng } from '../rng';

/**
 * War Room's fact bank for the Retro Bowl edition: every fact is a rule over the league data (the career lines, awards,
 * rings, Hall of Fame, the reconstructed club stints, signature clubs, nicknames and family ties), never written by
 * hand. A template is one rule ("Played for the {club}"); a fact is one instance of it with the set of eligible
 * players it is true for. Facts held by one player only, or by most of the pool, are dropped: one gives a player away,
 * the other says nothing.
 *
 * The NFL edition also reads draft, college, birthday, height and weight, club-season rosters and honours boards. None
 * of those exist for the league save, so those families are absent here. Real NFL legends are never in the bank, and
 * whether a player is active or retired is never a clue.
 */

export interface CaseFiles {
  extras: IndexedExtras;
}

export type Tier = 1 | 2 | 3;

export interface Fact {
  id: string;
  template: string;
  family: string;
  text: string;
  holders: Set<string>;
  /** -log2 share of the pool, eased by how famous the holders are */
  obscurity: number;
  tier: Tier;
  /** clubs the text names: two bullets naming the same club spend a clue on one hint */
  clubs: string[];
}

export interface Bank {
  facts: Fact[];
  byPlayer: Map<string, Fact[]>;
  /** eligible players by key */
  pool: Map<string, GamePlayer>;
  /** recognisability 0..1 (rating, legacy, honours, games), for ALL */
  recog: Map<string, number>;
  templates: number;
  /** the lowest value in the pool */
  floor: number;
  value: (key: string) => number;
}

const POS_NAME: Record<Position, string> = {
  QB: 'Quarterback',
  RB: 'Running back',
  WR: 'Wide receiver',
  TE: 'Tight end',
  OL: 'Offensive lineman',
  LB: 'Linebacker',
  DB: 'Defensive back',
  DL: 'Defensive lineman',
};
const DEF: Position[] = ['LB', 'DB', 'DL'];
const num = (n: number) => n.toLocaleString('en-US');
const clubName = (full: string) => findNFLTeam(full)?.name ?? full;
const decade = (y: number) => (y < 10 ? 'Y1–Y9' : `Y${Math.floor(y / 10) * 10}–Y${Math.floor(y / 10) * 10 + 9}`);

/** Career marks per position: [label, field on the player, positions]; thresholds come from the pool itself */
const CAREER_MARKS: [string, string, Position[]][] = [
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
  ['career forced fumbles', 'forcedFumbles', DEF],
];

// the same fact always reads the same way, but different stars get different wording
const hash = (t: string) => {
  let h = 0;
  for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
  return Math.abs(h);
};
const TEAMMATE_LINES = [(n: string) => `Teammate of ${n}`, (n: string) => `Shared a locker room with ${n}`, (n: string) => `Lined up on the same club as ${n}`, (n: string) => `Once on a roster with ${n}`];
const teammateLine = (name: string, star: string) => TEAMMATE_LINES[hash(star) % TEAMMATE_LINES.length](name);

/** Round thresholds 1, 2, 2.5, 5 x 10^k that the stat's leaders clear */
const marksFor = (max: number): number[] => {
  const out: number[] = [];
  for (let k = 0; Math.pow(10, k) <= max; k++) for (const m of [1, 2, 2.5, 5]) out.push(m * Math.pow(10, k));
  return out.filter((t) => t >= 5 && t >= max * 0.04 && t <= max);
};

export const buildBank = (players: GamePlayer[], values: Map<string, number>, files: CaseFiles): Bank => {
  const { extras } = files;
  const pool = new Map<string, GamePlayer>();
  for (const p of players) {
    if (isLegend(p)) continue;
    const key = playerKey(p);
    if (values.has(key)) pool.set(key, p);
  }
  const keys = [...pool.keys()];
  const N = keys.length;

  // fame: each player's value as a percentile of the pool
  const sortedVals = keys.map((k) => values.get(k) ?? 0).sort((a, b) => a - b);
  const pct = (v: number) => {
    let lo = 0;
    let hi = sortedVals.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (sortedVals[m] < v) lo = m + 1;
      else hi = m;
    }
    return N ? lo / N : 0;
  };
  const fame = new Map(keys.map((k) => [k, pct(values.get(k) ?? 0)]));
  const honoursOf = new Map<string, number>();
  const gamesOf = new Map<string, number>();
  const clubsOf = new Map<string, number>();

  // ---------- collect facts ----------
  const raw = new Map<string, { template: string; family: string; text: string; holders: Set<string> }>();
  const templates = new Set<string>();
  const add = (key: string, family: string, template: string, inst: string, text: string) => {
    templates.add(template);
    const id = `${template}:${inst}`;
    let f = raw.get(id);
    if (!f) raw.set(id, (f = { template, family, text, holders: new Set() }));
    f.holders.add(key);
  };

  // each player's club years from his reconstructed stints (years are save seasons; a placeholder-year stint says the club only)
  interface Span {
    club: string;
    from: number;
    to: number;
  }
  const spansOf = new Map<string, { spans: Span[]; exact: boolean }>();
  for (const k of keys) {
    const p = pool.get(k)!;
    const st = getStints(extras, p.name);
    const spans = (st?.stints ?? []).map((s) => ({ club: clubName(s.team), from: s.from, to: s.to }));
    if (!spans.length && findNFLTeam(p.team)) spans.push({ club: clubName(p.team ?? ''), from: 0, to: 0 });
    spansOf.set(k, { spans, exact: !!st && !st.approx });
  }
  // stars for "teammate of": the top 60 of the pool by value whose years are known
  const stars = [...keys].filter((k) => spansOf.get(k)!.exact).sort((a, b) => (values.get(b) ?? 0) - (values.get(a) ?? 0)).slice(0, 60);
  const seasonsTogether = (a: Span[], b: Span[]) => {
    let n = 0;
    for (const x of a) for (const y of b) if (x.club === y.club) n += Math.max(0, Math.min(x.to, y.to) - Math.max(x.from, y.from) + 1);
    return n;
  };

  // marks that the pool's leaders reach, per field
  const markTable = CAREER_MARKS.map(([label, field, poss]) => {
    const vals = keys.filter((k) => poss.includes(pool.get(k)!.position)).map((k) => Number((pool.get(k) as unknown as Record<string, number>)[field]) || 0);
    return { label, field, poss, marks: marksFor(Math.max(0, ...vals)) };
  });

  const div = (club: string) => {
    const t = findNFLTeam(club);
    return t ? `${t.conference} ${t.division}` : null;
  };

  for (const key of keys) {
    const p = pool.get(key)!;
    const pos = p.position;
    const rec = p as unknown as Record<string, number>;
    const { spans, exact } = spansOf.get(key)!;

    // position
    add(key, 'position', 'position', pos, POS_NAME[pos]);

    // honours
    let hon = 0;
    const award = (n: number, inst: string, one: string, many: string) => {
      if (n >= 1) {
        add(key, 'honours', 'award', inst, one);
        hon++;
      }
      if (n >= 2) add(key, 'honours', 'award-multi', inst, many);
    };
    award(p.mvp, 'mvp', 'Has an MVP', '2+ MVP awards');
    award(p.opoy, DEF.includes(pos) ? 'dpoy' : 'opoy', DEF.includes(pos) ? 'Won Defensive Player of the Year' : 'Won Offensive Player of the Year', DEF.includes(pos) ? '2+ Defensive Player of the Year awards' : '2+ Offensive Player of the Year awards');
    award(p.sbmvp, 'sbmvp', 'Won Super Bowl MVP', '2+ Super Bowl MVP awards');
    award(p.roty, 'roty', 'Won Rookie of the Year', '');
    if (p.rings >= 1) add(key, 'honours', 'rings', '1', 'Won a Super Bowl');
    for (const n of [2, 3, 5]) if (p.rings >= n) add(key, 'honours', 'rings', String(n), `${n}+ Super Bowl rings`);
    if (isHallOfFamer(p)) add(key, 'honours', 'hof', 'yes', 'In the Hall of Fame');
    if (!p.mvp && !p.opoy && !p.sbmvp && !p.roty && !p.rings && p.games >= 80) add(key, 'honours', 'no-hardware', 'yes', '80+ games, no ring or major award');
    honoursOf.set(key, hon + Math.min(3, p.rings));
    gamesOf.set(key, p.games);

    // clubs
    const clubs = new Set(spans.map((s) => s.club));
    clubsOf.set(key, clubs.size);
    for (const c of clubs) add(key, 'clubs', 'club', c, `Played for the ${c}`);
    const divs = new Set([...clubs].map(div).filter((d): d is string => !!d));
    for (const d of divs) add(key, 'clubs', 'division', d, `Played in ${d}`);
    const list = [...clubs].sort();
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) add(key, 'clubs', 'club-pair', `${list[i]}:${list[j]}`, `Played for both the ${list[i]} and ${list[j]}`);
    if (clubs.size === 1 && p.games >= 100) add(key, 'clubs', 'one-club', [...clubs][0], `A one-club career with the ${[...clubs][0]}`);
    for (const n of [3, 4]) if (clubs.size >= n) add(key, 'clubs', 'club-count', String(n), `Played for ${n}+ clubs`);
    if (exact) {
      const years = new Map<string, number>();
      spans.forEach((s) => years.set(s.club, (years.get(s.club) ?? 0) + (s.to - s.from + 1)));
      if ([...years.values()].some((y) => y >= 8)) add(key, 'clubs', 'club-long', 'yes', '8+ seasons with one club');
      const seen = new Set<string>();
      for (const s of spans) {
        if (seen.has(s.club)) {
          add(key, 'path', 'second-stint', 'yes', 'Left a club and later came back to it');
          add(key, 'path', 'second-stint-club', s.club, `Had two separate stints with the ${s.club}`);
        }
        seen.add(s.club);
      }
      // the decades he played in
      const decs = new Set<string>();
      spans.forEach((s) => {
        for (let y = s.from; y <= s.to; y++) decs.add(decade(y));
      });
      decs.forEach((d) => add(key, 'era', 'played-decade', d, `Played in ${d}`));
    }
    // where he is best known
    const known = findNFLTeam(bannerTeamOf(p))?.name;
    if (known) add(key, 'clubs', 'known-club', known, `Best known with the ${known}`);

    // games and career marks
    for (const b of [100, 200, 300]) if (p.games >= b) add(key, 'era', 'games', String(b), `${b}+ games played`);
    for (const t of markTable) {
      if (!t.poss.includes(pos)) continue;
      const v = Number(rec[t.field]) || 0;
      for (const m of t.marks) if (v >= m) add(key, 'stats', 'career-mark', `${t.field}:${m}`, `${num(m)}+ ${t.label}`);
    }

    // teammates of a star (2+ seasons on a club together, both stint lists dated)
    if (exact)
      for (const s of stars) {
        if (s === key) continue;
        if (seasonsTogether(spans, spansOf.get(s)!.spans) >= 2) add(key, 'teammates', 'teammate', s, teammateLine(displayName(pool.get(s)!.name), s));
      }

    // names and ties
    const { first, last } = firstAndLast(p.name);
    if (first) add(key, 'names', 'first-name', first, `First name ${first}`);
    if (last) add(key, 'names', 'last-name', last, `Last name ${last}`);
    if (/^([A-Z]\.){1,3}\s?[A-Z]/.test(p.name)) add(key, 'names', 'initials', 'yes', 'Goes by his initials');
    if (/\b(Jr\.?|Sr\.?|II|III|IV)\b/.test(p.name)) add(key, 'names', 'suffix', 'yes', 'Has a Jr., II, III or IV in his name');
    if (p.nickname) add(key, 'names', 'nickname', 'yes', 'Has a nickname');
    if (getFamilyTies(extras, p.name).length || extras.family[normalizeName(p.name)]) add(key, 'names', 'family', 'yes', 'Has family in the league');
  }

  // ---------- score obscurity, drop facts that give a player away or say nothing ----------
  const facts: Fact[] = [];
  const byPlayer = new Map<string, Fact[]>();
  for (const [id, f] of raw) {
    const n = f.holders.size;
    if (n < 2 || n > N * 0.6 || !f.text) continue;
    let fsum = 0;
    for (const k of f.holders) fsum += fame.get(k) ?? 0;
    const avgFame = fsum / n;
    const rarity = -Math.log2(n / N);
    // facts about famous players are better known: ease them; star-referencing facts read easier too
    const obscurity = rarity * (1.15 - avgFame * 0.45) - (/^teammate:/.test(id) ? 0.5 : 0);
    // a few hundred players, not thousands: the bands sit lower than the NFL edition's
    const tier: Tier = obscurity < 3.4 ? 1 : obscurity < 5.4 ? 2 : 3;
    const fact: Fact = { id, template: f.template, family: f.family, text: f.text, holders: f.holders, obscurity, tier, clubs: NFL_TEAMS.filter((t) => new RegExp(`\\b${t.name}\\b`).test(f.text)).map((t) => t.abbreviation) };
    facts.push(fact);
    for (const k of f.holders) {
      let arr = byPlayer.get(k);
      if (!arr) byPlayer.set(k, (arr = []));
      arr.push(fact);
    }
  }

  const pctOf = (m: Map<string, number>) => {
    const sorted = keys.map((k) => m.get(k) ?? 0).sort((a, b) => a - b);
    return (v: number) => {
      let lo = 0;
      let hi = sorted.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sorted[mid] < v) lo = mid + 1;
        else hi = mid;
      }
      return N ? lo / N : 0;
    };
  };
  const legacy = new Map(keys.map((k) => [k, Number(pool.get(k)!.careerLegacy) || 0]));
  const legacyPct = pctOf(legacy);
  const gamesPct = pctOf(gamesOf);
  // Recognisable is not the same as good: hardware or a long legacy makes a name known on its own, so half the score
  // is the strongest single signal and half a blend.
  const recog = new Map(
    keys.map((k) => {
      const hon = Math.min(1, (honoursOf.get(k) ?? 0) / 4);
      const leg = legacyPct(legacy.get(k) ?? 0);
      const val = fame.get(k) ?? 0;
      const gms = gamesPct(gamesOf.get(k) ?? 0);
      const clubs = Math.min(1, ((clubsOf.get(k) ?? 1) - 1) / 4);
      const blend = 0.25 * hon + 0.3 * leg + 0.2 * val + 0.15 * gms + 0.1 * clubs;
      return [k, 0.5 * Math.max(hon, leg) + 0.5 * blend];
    }),
  );

  return { facts, byPlayer, pool, recog, templates: templates.size, floor: sortedVals[0] ?? 0, value: (k) => values.get(k) ?? 0 };
};

// ---------- building a board ----------

export type Mode = 'scout' | 'blind';

export interface Locker {
  no: number;
  key: string;
  player: GamePlayer;
  value: number;
  bullets: Fact[];
  /** how many pool players fit every bullet (1 = only him) */
  matches: number;
}

// rand() is the arcade's random source, so a pass-and-play deal can run under a seed (rng.ts withSeed)
const rand = (n: number) => Math.floor(rng() * n);
const pickOne = <T>(a: T[]): T | undefined => a[rand(a.length)];
const shuffleArr = <T>(a: T[]) => {
  const o = [...a];
  for (let i = o.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [o[i], o[j]] = [o[j], o[i]];
  }
  return o;
};

/** How many players fit every bullet (only players at `pos` when a position board is being dealt). */
const countMatches = (bank: Bank, bullets: Fact[], pos?: Position) => {
  const [first, ...rest] = [...bullets].sort((a, b) => a.holders.size - b.holders.size);
  let n = 0;
  for (const k of first.holders) if ((!pos || bank.pool.get(k)?.position === pos) && rest.every((f) => f.holders.has(k))) n++;
  return n;
};

/**
 * A locker's bullets: one per tier for Scout (easy, medium, hard), a medium and a hard one for Blind, all from
 * different families. Every set must fit 2+ pool players; a star (top 10% by value) needs 4+ on Scout so the
 * easy bullet can't name him outright. The best of a few tries is the set whose match count is nearest the target.
 */
/** One fact from the options: a template first, then one of its facts, so a template with dozens of instances
 * ("Teammate of ...") is no likelier than one with a single instance ("Born on Halloween"). Templates already used
 * twice on this board are skipped while others remain. */
const pickFact = (options: Fact[], boardUse?: Map<string, number>): Fact | undefined => {
  const fresh = boardUse ? options.filter((o) => (boardUse.get(o.template) ?? 0) < 2) : options;
  const pool = fresh.length ? fresh : options;
  const byTemplate = new Map<string, Fact[]>();
  for (const o of pool) (byTemplate.get(o.template) ?? byTemplate.set(o.template, []).get(o.template)!).push(o);
  return pickOne(pickOne([...byTemplate.values()]) ?? []);
};

export const bulletsFor = (bank: Bank, key: string, mode: Mode, star: boolean, pos?: Position, boardUse?: Map<string, number>): { bullets: Fact[]; matches: number } | null => {
  // a position board: every case is that position, so "plays X" says nothing and matches count within the position
  const facts = (bank.byPlayer.get(key) ?? []).filter((f) => f.template !== 'debut-year' && !(pos && f.template === 'position'));
  const tiers: Tier[][] =
    mode === 'scout'
      ? [[1], [2], [3, 2]]
      : [
          [2, 1],
          [3, 2],
        ];
  // a position board draws on a few dozen players, so a set may fit only him there (the league has far fewer players than the NFL's)
  const need = pos ? 1 : mode === 'scout' && star ? 4 : 2;
  const target = mode === 'scout' ? 6 : 3;
  let best: { bullets: Fact[]; matches: number; score: number } | null = null;
  for (let tries = 0; tries < 60; tries++) {
    const used = new Set<string>();
    const bullets: Fact[] = [];
    const named = new Set<string>();
    for (const want of tiers) {
      const options = facts.filter((f) => want.includes(f.tier) && !used.has(f.family) && !f.clubs.some((c) => named.has(c)));
      const rest = facts.filter((f) => !used.has(f.family) && !f.clubs.some((c) => named.has(c)));
      const f = pickFact(options.filter((o) => o.tier === want[0]), boardUse) ?? pickFact(options, boardUse) ?? pickFact(rest, boardUse);
      if (!f) break;
      used.add(f.family);
      f.clubs.forEach((c) => named.add(c));
      bullets.push(f);
    }
    if (bullets.length !== tiers.length) continue;
    const matches = countMatches(bank, bullets, pos);
    if (matches < need) continue;
    const score = Math.abs(Math.log((matches + 1) / (target + 1)));
    if (!best || score < best.score) best = { bullets, matches, score };
    if (score < 0.2) break;
  }
  return best ? { bullets: best.bullets.sort((a, b) => a.tier - b.tier), matches: best.matches } : null;
};

export const LOCKERS = 12;
/** value bands of the board, from the top of the pool down: [share of the pool from, to, how many] (a few big values, many small) */
const BANDS: [number, number, number][] = [
  [0, 0.02, 2],
  [0.02, 0.1, 2],
  [0.1, 0.3, 3],
  [0.3, 0.8, 5],
];

export type Board = 'ALL' | Position;
export const BOARDS: Board[] = ['ALL', 'QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB'];

/** The boards this pool can deal: ALL plus every position with enough eligible players (the arcade pool may have no kickers). */
const dealable = new WeakMap<Bank, Board[]>();
export const boardsFor = (bank: Bank): Board[] => {
  let hit = dealable.get(bank);
  if (!hit) {
    // a position board must fill all twelve cases
    hit = BOARDS.filter((b) => b === 'ALL' || [...bank.pool.keys()].filter((k) => bank.pool.get(k)!.position === b && (bank.byPlayer.get(k)?.length ?? 0) >= 5).length >= 30).filter((b) => b === 'ALL' || Array.from({ length: 6 }, () => dealBoard(bank, 'scout', b).length).every((n) => n === LOCKERS));
    dealable.set(bank, hit);
  }
  return hit;
};

/** ALL: [share of the pool by recognisability from, to, how many]: mostly names you know (stars, busts, journeymen), a few deep cuts */
const ALL_BANDS: [number, number, number][] = [
  [0, 0.03, 4],
  [0.03, 0.1, 5],
  [0.25, 1, 3],
];

/**
 * Twelve cases. A position board takes that position only, spread over rating bands (a few stars, many depth
 * players); ALL leans on recognisable names (nine from the top 10% by recognisability) with three deep cuts.
 */
export const dealBoard = (bank: Bank, mode: Mode, board: Board = 'ALL'): Locker[] => {
  const pos = board === 'ALL' ? undefined : board;
  const eligible = [...bank.pool.keys()].filter((k) => (bank.byPlayer.get(k)?.length ?? 0) >= 5 && (!pos || bank.pool.get(k)!.position === pos));
  const byValue = [...eligible].sort((a, b) => bank.value(b) - bank.value(a));
  const ranked = pos ? byValue : [...eligible].sort((a, b) => (bank.recog.get(b) ?? 0) - (bank.recog.get(a) ?? 0));
  const starCut = bank.value(byValue[Math.floor(byValue.length * 0.1)] ?? '') || Infinity;
  const picked: Locker[] = [];
  const usedPos = new Map<string, number>();
  const usedVals = new Set<number>();
  const boardUse = new Map<string, number>();
  for (const [from, to, count] of pos ? BANDS : ALL_BANDS) {
    const a = Math.floor(ranked.length * from);
    const slice = shuffleArr(ranked.slice(a, Math.max(Math.floor(ranked.length * to), a + count)));
    let got = 0;
    // first pass: a new value and (ALL) at most three per position; second pass fills what's missing without those limits
    for (const strict of [true, false]) {
      for (const k of slice) {
        if (got >= count) break;
        const p = bank.pool.get(k)!;
        if (picked.some((x) => x.key === k)) continue;
        if (strict && ((!pos && (usedPos.get(p.position) ?? 0) >= 3) || usedVals.has(bank.value(k)))) continue;
        const b = bulletsFor(bank, k, mode, bank.value(k) >= starCut, pos, boardUse);
        if (!b) continue;
        for (const f of b.bullets) boardUse.set(f.template, (boardUse.get(f.template) ?? 0) + 1);
        usedPos.set(p.position, (usedPos.get(p.position) ?? 0) + 1);
        usedVals.add(bank.value(k));
        picked.push({ no: 0, key: k, player: p, value: bank.value(k), bullets: b.bullets, matches: b.matches });
        got++;
      }
    }
  }
  return shuffleArr(picked).map((l, i) => ({ ...l, no: i + 1 }));
};

/** Steals: chances to look at another case and swap or keep */
export const CHANCES = 3;
