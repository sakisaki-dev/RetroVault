import { useMemo } from 'react';
import type { Player } from '@/types/player';
import { useLeague } from '@/context/LeagueContext';
import { findNFLTeam } from '@/utils/nflTeams';
import { openClub } from '@/utils/openClub';
import { useSchedule, type ScheduleSeason, type TableRow } from '@/utils/schedule';
import { useCareerSeasons, type CareerSeasonsFile } from '@/utils/careerSeasons';
import { normalizeName, usePlayerExtras } from '@/utils/playerExtras';
import { useLeagueContent } from '@/utils/leagueContent';
import { displayName } from '@/utils/displayName';

/**
 * Retro Bowl edition: the club page's "This season" data. Everything comes from what the save and the owner's uploads
 * hold: the weekly league scores and standings (schedule.json), the coached club's playoff games and the Super Bowl
 * list, each player's stints and his season-end career lines. Single seasons are not tracked, so the leaders are career
 * totals through that season's end. Nothing here is invented: what is not on file is left out.
 */

export { OPEN_CLUB_SEASON_EVENT } from '@/utils/openClub';
/** Opens a club's season (the This season tab). `season` defaults to the latest with weekly scores. */
export const openClubSeason = (club: string, season?: number) => openClub(club, { tab: 'season', season });
export const prefetchClubSeason = () => void import('@/components/clubseason/ClubSeasonSheet');

/** One player on a club-season's roster */
export interface RosterRow {
  k: string;
  /** His SEASON OVR that year (null = no line) */
  szn?: number;
  /** The card OVR at the season's end */
  ovr?: number;
  /** Career totals through the season's end, by stat key (see CAREER_STATS) */
  tot?: Record<string, number>;
}

/** The career totals the leaders show: the same five stats as the franchise boards */
export const CAREER_STATS: { key: string; label: string; unit: string; fields: Partial<Record<string, string[]>> }[] = [
  { key: 'pass', label: 'Passing yards', unit: 'yds', fields: { QB: ['yds'] } },
  { key: 'rush', label: 'Rushing yards', unit: 'yds', fields: { RB: ['ryds'], QB: ['ryds'] } },
  { key: 'rec', label: 'Receiving yards', unit: 'yds', fields: { WR: ['yds'], TE: ['yds'], RB: ['recyds'] } },
  { key: 'sck', label: 'Sacks', unit: 'sacks', fields: { DEF: ['sck'] } },
  { key: 'int', label: 'Interceptions', unit: 'INT', fields: { DEF: ['int'] } },
];
const GROUP: Record<string, string> = { QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', OL: 'OL', DL: 'DEF', LB: 'DEF', DB: 'DEF' };

export interface Ticket {
  week: number;
  bye?: boolean;
  type: string;
  opp?: string;
  home?: boolean;
  pf?: number;
  pa?: number;
  r?: 'W' | 'L' | 'T';
}

export interface SeasonResult {
  /** "Won Super Bowl CLVII", "Lost in the Divisional round", "Missed the playoffs"; empty when the file does not say */
  text: string;
  champion: boolean;
  playoffs: boolean;
  live: boolean;
}

export interface ClubSeasonData {
  year: number;
  roster: RosterRow[];
  cell: TableRow | null;
  schedule: ScheduleSeason | null;
  tickets: Ticket[];
  result: SeasonResult;
  /** The season's Super Bowl, when played */
  superBowl: { roman: string; winner: string | null; loser: string | null; score: string | null } | null;
}

const ROUND: Record<string, string> = { Wildcard: 'WC', 'Wild Card': 'WC', Divisional: 'DIV', Conference: 'CON', 'Super Bowl': 'SB' };
export const ROUND_LABEL: Record<string, string> = { WC: 'Wild Card', DIV: 'Divisional', CON: 'Conference championship', SB: 'Super Bowl' };

const seasonNum = (id: string) => Number(id.replace(/^Y/, ''));

/** The seasons with weekly scores, newest first */
export const useClubSeasonYears = (): number[] => {
  const schedule = useSchedule();
  return useMemo(() => (schedule ? Object.keys(schedule.seasons).map(seasonNum).sort((a, b) => b - a) : []), [schedule]);
};

const clubOf = (st: { team: string }) => findNFLTeam(st.team)?.name ?? st.team;

const careerAt = (data: CareerSeasonsFile | null | undefined, key: string, year: number) => {
  const rec = data?.players[key];
  if (!rec) return null;
  const row = rec.rows[year - rec.from];
  return row ? { row, rec } : null;
};

const ticketsFor = (s: ScheduleSeason, abbr: string, clubNick: string, sb: ClubSeasonData['superBowl'], sbScore: [number, number] | null): Ticket[] => {
  const mine = s.games.filter((g) => g.away === abbr || g.home === abbr);
  const byWeek = new Map(mine.map((g) => [g.week, g]));
  const last = Math.max(0, ...s.games.map((g) => g.week));
  const out: Ticket[] = [];
  for (let w = 1; w <= last; w += 1) {
    const g = byWeek.get(w);
    if (!g) {
      out.push({ week: w, bye: true, type: 'REG' });
      continue;
    }
    const home = g.home === abbr;
    const pf = home ? g.homeScore : g.awayScore;
    const pa = home ? g.awayScore : g.homeScore;
    out.push({ week: w, type: 'REG', opp: home ? g.away : g.home, home, pf, pa, r: pf > pa ? 'W' : pf < pa ? 'L' : 'T' });
  }
  if (s.coachAbbr === abbr) {
    s.coachGames
      .filter((g) => g.playoff && g.result && g.oppAbbr)
      .forEach((g) => out.push({ week: g.week, type: ROUND[g.round] ?? g.round, opp: g.oppAbbr, home: g.site === 'home', pf: g.for, pa: g.against, r: g.result }));
  } else if (sb && sbScore && (sb.winner === clubNick || sb.loser === clubNick)) {
    const won = sb.winner === clubNick;
    const oppNick = won ? sb.loser : sb.winner;
    const [hi, lo] = sbScore;
    out.push({ week: last + 1, type: 'SB', opp: findNFLTeam(oppNick)?.abbreviation, pf: won ? hi : lo, pa: won ? lo : hi, r: won ? 'W' : 'L' });
  }
  return out;
};

/** undefined while the weekly scores load; a season missing from them gives empty data */
export const useClubSeason = (abbr: string | undefined, year: number): ClubSeasonData | undefined => {
  const schedule = useSchedule();
  const career = useCareerSeasons();
  const extras = usePlayerExtras();
  const { content } = useLeagueContent();
  const { getAllPlayers, dataVersion } = useLeague();
  return useMemo(() => {
    if (!schedule || career === undefined || !abbr) return undefined;
    const team = findNFLTeam(abbr);
    const s = schedule.seasons[`Y${year}`] ?? null;
    const cell = s?.table.find((t) => t.abbr === abbr) ?? null;
    const sbRaw = content?.superBowls.find((x) => x.year === year);
    const superBowl = sbRaw ? { roman: sbRaw.roman, winner: sbRaw.winner, loser: sbRaw.loser, score: sbRaw.score } : null;
    const nums = (superBowl?.score ?? '').split('-').map(Number);
    const sbScore: [number, number] | null = nums.length === 2 && nums.every(Number.isFinite) ? [nums[0], nums[1]] : null;
    const tickets = s && team ? ticketsFor(s, abbr, team.name, superBowl, sbScore) : [];
    // the roster: every league player whose stints cover that season with this club
    const roster: RosterRow[] = [];
    if (team) {
      getAllPlayers().forEach((p: Player) => {
        if (p.isRealLegend) return;
        const st = extras.stints[normalizeName(p.name)];
        if (!st?.stints.some((x) => x.from <= year && year <= x.to && clubOf(x) === team.name)) return;
        // a season split between two clubs counts on neither roster (as the franchise boards do)
        const clubs = new Set(st.stints.filter((x) => x.from <= year && year <= x.to).map(clubOf));
        if (clubs.size > 1) return;
        const key = `${p.position}:${displayName(p.name)}`;
        const at = careerAt(career, key, year);
        const tot: Record<string, number> = {};
        const group = GROUP[p.position];
        if (at && career && group) {
          const names = career.fields[group];
          CAREER_STATS.forEach((c) =>
            c.fields[group]?.forEach((f) => {
              const i = names?.indexOf(f) ?? -1;
              const v = i >= 0 ? (at.row[5 + i] as number | null) : null;
              if (v) tot[c.key] = (tot[c.key] ?? 0) + v;
            }),
          );
        }
        roster.push({
          k: key,
          szn: at ? ((at.row[at.row.length - 1] as number | null) ?? undefined) : undefined,
          ovr: at ? at.row[0] : undefined,
          tot,
        });
      });
    }
    let result: SeasonResult = { text: '', champion: false, playoffs: false, live: false };
    if (superBowl && team) {
      if (superBowl.winner === team.name) result = { text: `Won Super Bowl ${superBowl.roman}`, champion: true, playoffs: true, live: false };
      else if (superBowl.loser === team.name) result = { text: `Lost Super Bowl ${superBowl.roman}`, champion: false, playoffs: true, live: false };
    }
    if (!result.text && s && s.coachAbbr === abbr) {
      const post = tickets.filter((t) => t.type !== 'REG');
      const lastPost = post[post.length - 1];
      result = lastPost
        ? { text: `Lost in the ${ROUND_LABEL[lastPost.type] ?? 'playoffs'}${lastPost.type === 'CON' ? '' : ' round'}`, champion: false, playoffs: true, live: false }
        : { text: 'Missed the playoffs', champion: false, playoffs: false, live: false };
    }
    return { year, roster, cell, schedule: s, tickets, result, superBowl };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedule, career, extras.stints, content, abbr, year, getAllPlayers, dataVersion]);
};

export const clubName = (abbr: string) => findNFLTeam(abbr)?.name ?? abbr;
export { ROUND as ROUND_SHORT_OF };
export const prettyYear = (n: number) => `Y${n}`;
