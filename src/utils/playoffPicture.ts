import type { SeasonView } from '@/utils/seasonLive';

/**
 * The playoff picture for a Retro Bowl season, as far as the data and the game's documented rules prove it.
 *
 * FORMAT (read, not assumed; see the info toggle on the Playoffs view):
 *  - 14 clubs: 7 a conference. The four division winners are seeds 1 to 4 (docs/SAVE_INVENTORY.md 7.11: the coach
 *    rating pays +4 / +3 / +2 / 0 for the 1 to 4 seed and halves when out of the playoffs), the rest are wild cards.
 *  - Rounds are Wild Card, Divisional, Conference, Super Bowl (the game's `finish` labels, weeks 19+ are the playoffs).
 *  - Only the 1 seed has a bye: in all ten seasons with weekly scores the coached club was the conference's top seed
 *    and played the Divisional round first; its Divisional opponent was a seed 4 to 7 (seed 7 twice, never an 8th),
 *    which a 7-club field with one bye fits and a 6-club one (two byes) does not.
 *
 * NOT DOCUMENTED: the tiebreakers (and whether a tie counts half a win). So nothing here breaks a tie: a seed is shown
 * as a number only when it holds whatever the tiebreak, otherwise as a range, and clinch / elimination marks come from
 * a bound check on wins alone that is sound under any tiebreak and either way of counting ties.
 */
export type Conf = 'AFC' | 'NFC';
export type Mark = 'z' | 'y' | 'x' | 'e';
export type Cat = 'div' | 'wc' | 'tie';
/** in: certainly a playoff club; line: depends on a tiebreak or the games left; out: certainly not */
export type Status = 'in' | 'line' | 'out';

export interface PickRow {
  abbr: string;
  team: string;
  conf: Conf;
  division: string;
  w: number;
  l: number;
  t: number;
  /** regular-season games still to play */
  rem: number;
  /** the game's own division order once the season is final (1 = division winner) */
  divRank?: number | null;
  diff?: number;
}
export interface Entry extends PickRow {
  cat: Cat;
  /** best and worst seed the record can still give (worst capped at 8 = "out of the field") */
  lo: number;
  hi: number;
  status: Status;
  mark: Mark | null;
}
export interface Picture {
  final: boolean;
  /** each conference in display order (seeds first, then the rest) */
  conf: Record<Conf, Entry[]>;
  marks: Map<string, Mark>;
  /** seeds that hold whatever the tiebreak */
  seeds: Map<string, number>;
  /** certainly in the field (final seasons only: the clubs the rules prove made it) */
  made: Set<string>;
  /** some club's seed or place in the field rests on a tiebreak the game doesn't document */
  hasTies: boolean;
  spots: number;
}

export const SPOTS = 7;
const DIVISIONS = 4;
const WILD = SPOTS - DIVISIONS;

/** a is at least as good as b on wins and losses, and better on one: true whatever a tie counts as */
const dom = (a: PickRow, b: PickRow) => a.w >= b.w && a.l <= b.l && (a.w > b.w || a.l < b.l);

/** the most wins a club can finish with (every tie counted as a win: the rival's best case) */
const ceil = (r: PickRow) => r.w + r.t + r.rem;

/**
 * The bound check (the NFL edition's `bounds`, with ties taken against the club): z top seed and bye, y division,
 * x a playoff spot, e eliminated, proved from wins alone.
 */
export const bounds = (rows: readonly PickRow[]): Map<string, Mark> => {
  const out = new Map<string, Mark>();
  (['AFC', 'NFC'] as const).forEach((conf) => {
    const cl = rows.filter((r) => r.conf === conf);
    cl.forEach((a) => {
      const mates = cl.filter((t) => t.division === a.division && t !== a);
      const others = cl.filter((t) => t !== a);
      // the club's wins only go up, and a tie is not counted for it: its floor is its wins now
      if (mates.every((t) => ceil(t) < a.w)) {
        out.set(a.abbr, others.every((t) => ceil(t) < a.w) ? 'z' : 'y');
        return;
      }
      // a spot: fewer than three clubs besides the division winners could still finish at or above the floor
      const per = new Map<string, number>();
      others.filter((t) => ceil(t) >= a.w).forEach((t) => per.set(t.division, (per.get(t.division) ?? 0) + 1));
      let wc = 0;
      per.forEach((c) => (wc += Math.max(0, c - 1)));
      if (wc < WILD) {
        out.set(a.abbr, 'x');
        return;
      }
      // out: clubs already strictly above the club's best finish, one in its own division and three beyond the winners
      const ahead = new Map<string, number>();
      others.filter((t) => t.w > ceil(a)).forEach((t) => ahead.set(t.division, (ahead.get(t.division) ?? 0) + 1));
      let aw = 0;
      ahead.forEach((c) => (aw += Math.max(0, c - 1)));
      if ((ahead.get(a.division) ?? 0) >= 1 && aw >= WILD) out.set(a.abbr, 'e');
    });
  });
  return out;
};

/** Seeds, ranges and field status for one conference. */
const conference = (rows: PickRow[], final: boolean): Entry[] => {
  const cat = new Map<string, Cat>();
  const divs = new Set(rows.map((r) => r.division));
  divs.forEach((d) => {
    const m = rows.filter((r) => r.division === d);
    const ranked = final && m.every((r) => r.divRank != null);
    if (ranked) {
      m.forEach((r) => cat.set(r.abbr, r.divRank === 1 ? 'div' : 'wc'));
      return;
    }
    // in progress: a division's leader is the club no mate is ahead of, a winner only when it is the only one
    const top = m.filter((r) => !m.some((x) => dom(x, r)));
    m.forEach((r) => cat.set(r.abbr, top.includes(r) ? (top.length === 1 ? 'div' : 'tie') : 'wc'));
  });
  const above = (x: PickRow, a: PickRow) => {
    const cx = cat.get(x.abbr)!;
    const ca = cat.get(a.abbr)!;
    if (ca === 'div' || ca === 'tie') return cx === 'div' && dom(x, a);
    return cx === 'div' || dom(x, a);
  };
  const entries: Entry[] = rows.map((a) => {
    const c = cat.get(a.abbr)!;
    let lo = 1;
    let hi = 1;
    rows.forEach((x) => {
      if (x === a) return;
      if (above(x, a)) lo += 1;
      if (!above(a, x)) hi += 1;
    });
    if (c === 'wc') lo = Math.max(lo, DIVISIONS + 1);
    if (c === 'div') hi = Math.min(hi, DIVISIONS);
    hi = Math.min(hi, SPOTS + 1);
    const status: Status = hi <= SPOTS ? 'in' : lo > SPOTS ? 'out' : 'line';
    return { ...a, cat: c, lo, hi, status, mark: null };
  });
  const pct = (r: PickRow) => (r.w + r.t / 2) / Math.max(1, r.w + r.l + r.t);
  // display order only (not a rule): best possible seed, then worst, then win %, point difference, name
  return entries.sort((p, q) => p.lo - q.lo || p.hi - q.hi || pct(q) - pct(p) || (q.diff ?? 0) - (p.diff ?? 0) || p.abbr.localeCompare(q.abbr));
};

/**
 * `played`: clubs the data shows in a playoff game (the coached club's playoff games and the Super Bowl), which settle
 * a club the rules leave on the line.
 */
export const picture = (rows: readonly PickRow[], played?: ReadonlySet<string>): Picture => {
  const left = rows.reduce((n, r) => n + r.rem, 0);
  const final = left === 0;
  const marks = final ? new Map<string, Mark>() : bounds(rows);
  const conf = { AFC: conference(rows.filter((r) => r.conf === 'AFC'), final), NFC: conference(rows.filter((r) => r.conf === 'NFC'), final) };
  const seeds = new Map<string, number>();
  const made = new Set<string>();
  let hasTies = false;
  (['AFC', 'NFC'] as const).forEach((k) =>
    conf[k].forEach((e) => {
      e.mark = marks.get(e.abbr) ?? null;
      if (final && played?.has(e.abbr)) e.status = 'in';
      if (e.lo === e.hi && e.lo <= SPOTS) seeds.set(e.abbr, e.lo);
      if (final && e.status === 'in') made.add(e.abbr);
      if (e.status === 'line' || (e.status === 'in' && e.lo !== e.hi)) hasTies = true;
    }),
  );
  return { final, conf, marks, seeds, made, hasTies, spots: SPOTS };
};

const abbrOf = (rows: SeasonView['table']) => {
  const m = new Map<string, string>();
  rows.forEach((r) => {
    m.set(r.abbr, r.abbr);
    m.set(r.team, r.abbr);
  });
  return m;
};

/** The Season page's rows for the picture: records from the table, games still to play from the week lists. */
export const pickRows = (season: SeasonView): PickRow[] => {
  const ab = abbrOf(season.table);
  const rem = new Map<string, number>();
  (season.weeks ?? []).forEach((wk) =>
    wk.games.forEach((g) => {
      if (g.awayScore !== undefined && g.homeScore !== undefined) return;
      [g.away, g.home].forEach((c) => {
        const a = ab.get(c);
        if (a) rem.set(a, (rem.get(a) ?? 0) + 1);
      });
    }),
  );
  return season.table
    .filter((r) => (r.conference === 'AFC' || r.conference === 'NFC') && r.division)
    .map((r) => ({
      abbr: r.abbr,
      team: r.team,
      conf: r.conference as Conf,
      division: r.division as string,
      w: r.w,
      l: r.l,
      t: r.t,
      rem: rem.get(r.abbr) ?? 0,
      divRank: r.divisionRank,
      diff: Number.isFinite(r.diff) ? r.diff : undefined,
    }));
};

/** Whether the picture can be drawn: a full 32-club table with divisions, and weekly games to count what is left. */
export const canPick = (season: SeasonView) => {
  const rows = pickRows(season);
  return rows.length === 32 && (season.weeks?.length ?? 0) > 0;
};

/** The seed cell: a number, a range, "7+" for a club whose place in the field rests on a tiebreak, a dash when out. */
export const seedText = (e: Pick<Entry, 'lo' | 'hi' | 'status'>) =>
  e.status === 'out' ? '\u2013' : e.status === 'line' ? `${e.lo}+` : e.lo === e.hi ? String(e.lo) : `${e.lo}\u2013${Math.min(e.hi, SPOTS)}`;

/** Clubs the season's data shows playing a playoff game: the coached club's playoff games and both Super Bowl clubs. */
export const playedPlayoffs = (season: SeasonView): Set<string> => {
  const out = new Set<string>();
  const ab = abbrOf(season.table);
  season.coachGames.forEach((g) => {
    if (g.week > 18 && g.oppAbbr) {
      out.add(g.oppAbbr);
      out.add(season.coachAbbr);
    }
  });
  if (season.superBowl) [season.superBowl.winner, season.superBowl.loser].forEach((n) => ab.get(n) && out.add(ab.get(n)!));
  return out;
};
