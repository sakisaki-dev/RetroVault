import { useMemo } from 'react';
import { useCareerSeasons, type CareerSeasonsFile } from '@/utils/careerSeasons';
import { useLeague } from '@/context/LeagueContext';
import { normalizeName, usePlayerExtras, type IndexedExtras as PlayerExtras } from '@/utils/playerExtras';
import { findNFLTeam } from '@/utils/nflTeams';
import { groupOf, type Group } from '@/components/stats/comps/graphs/statDefs';
import type { Position } from '@/types/player';

/**
 * The Season page's Leaders, from the season-end career lines (career_seasons.json). This edition keeps no single-season
 * stats, so a board is each player's CAREER total at that season's end (top five per stat) and an award is a season in
 * which his career count of it rose between two consecutive season ends. Nothing here is estimated.
 */

export const LEADER_STATS: { id: string; label: string; group: 'pass' | 'rush' | 'rec' | 'def'; of: (g: Group, t: Record<string, number>) => number | undefined }[] = [
  { id: 'pyds', label: 'Passing yards', group: 'pass', of: (g, t) => (g === 'QB' ? t.yds : undefined) },
  { id: 'ptd', label: 'Passing TD', group: 'pass', of: (g, t) => (g === 'QB' ? t.td : undefined) },
  { id: 'ryds', label: 'Rushing yards', group: 'rush', of: (g, t) => (g === 'QB' || g === 'RB' ? t.ryds : undefined) },
  { id: 'rtd', label: 'Rushing TD', group: 'rush', of: (g, t) => (g === 'QB' || g === 'RB' ? t.rtd : undefined) },
  { id: 'rec', label: 'Receptions', group: 'rec', of: (g, t) => (g === 'RB' || g === 'WR' || g === 'TE' ? t.rec : undefined) },
  { id: 'recyds', label: 'Receiving yards', group: 'rec', of: (g, t) => (g === 'RB' ? t.recyds : g === 'WR' || g === 'TE' ? t.yds : undefined) },
  { id: 'rectd', label: 'Receiving TD', group: 'rec', of: (g, t) => (g === 'RB' ? t.rectd : g === 'WR' || g === 'TE' ? t.td : undefined) },
  { id: 'tkl', label: 'Tackles', group: 'def', of: (g, t) => (g === 'DEF' ? t.tkl : undefined) },
  { id: 'sck', label: 'Sacks', group: 'def', of: (g, t) => (g === 'DEF' ? t.sck : undefined) },
  { id: 'int', label: 'Interceptions', group: 'def', of: (g, t) => (g === 'DEF' ? t.int : undefined) },
];

/** [key, name, position, club, value, games] */
export type LeaderRow = [key: string, name: string, pos: string, club: string, value: number, games: number];
export interface AwardWin {
  k: string;
  n: string;
  pos: string;
  team: string;
}
export interface SeasonBoard {
  /** The season end the boards are read at (the newest recorded one when the season is still in progress) */
  through: number;
  awards: Record<string, AwardWin[]>;
  leaders: Record<string, LeaderRow[]>;
}

const AWARD_IDS = ['mvp', 'opoy', 'dpoy', 'sbmvp'];

const clubIn = (extras: PlayerExtras, name: string, year: number, fallback: string): string => {
  const st = extras.stints[normalizeName(name)]?.stints.find((s) => s.from <= year && year <= s.to);
  return findNFLTeam(st?.team ?? '')?.name ?? findNFLTeam(fallback)?.name ?? '';
};

export const buildSeasonBoard = (file: CareerSeasonsFile, year: number, extras: PlayerExtras, teamNow: Map<string, string>): SeasonBoard | null => {
  if (!file.seasons.length) return null;
  const through = Math.min(year, file.seasons[file.seasons.length - 1]);
  const at = file.seasons.indexOf(through);
  if (at < 0) return null;
  const awards: Record<string, AwardWin[]> = {};
  const lists: Record<string, LeaderRow[]> = {};
  for (const [key, p] of Object.entries(file.players)) {
    const i = through - p.from;
    const row = i >= 0 ? p.rows[i] : null;
    if (!row) continue;
    const c = key.indexOf(':');
    const pos = key.slice(0, c);
    const name = key.slice(c + 1);
    const grp = groupOf(pos as Position);
    const fields = file.fields[grp];
    if (!fields) continue;
    const totals: Record<string, number> = {};
    fields.forEach((f, j) => (totals[f] = Number(row[5 + j]) || 0));
    const prev = i > 0 ? p.rows[i - 1] : null;
    const club = clubIn(extras, name, through, teamNow.get(key) ?? '');
    // only a season he was on the roster for (games rose) can lead or win
    if (prev && through === year) {
      for (const a of AWARD_IDS) {
        const j = fields.indexOf(a);
        if (j >= 0 && (Number(row[5 + j]) || 0) > (Number(prev[5 + j]) || 0)) (awards[a] ??= []).push({ k: key, n: name, pos, team: club });
      }
    }
    for (const s of LEADER_STATS) {
      const v = s.of(grp, totals);
      if (v && v > 0) (lists[s.id] ??= []).push([key, name, pos, club, v, totals.g ?? 0]);
    }
  }
  const leaders: Record<string, LeaderRow[]> = {};
  for (const [id, rows] of Object.entries(lists)) leaders[id] = rows.sort((a, b) => b[4] - a[4]).slice(0, 5);
  return { through, awards, leaders };
};

/** The board for a season: undefined while the data loads, null when there is none. */
export const useSeasonBoard = (year: number | null): SeasonBoard | null | undefined => {
  const file = useCareerSeasons();
  const extras = usePlayerExtras();
  const { getAllPlayers, dataVersion } = useLeague();
  return useMemo(() => {
    if (file === undefined) return undefined;
    if (!file || year === null) return null;
    const teamNow = new Map<string, string>();
    getAllPlayers().forEach((p) => teamNow.set(`${p.position}:${p.name}`, p.team ?? ''));
    return buildSeasonBoard(file, year, extras, teamNow);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, year, extras, getAllPlayers, dataVersion]);
};
