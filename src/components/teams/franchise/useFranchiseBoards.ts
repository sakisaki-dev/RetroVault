import { useMemo } from 'react';
import type { Player } from '@/types/player';
import { useCareerSeasons, type CareerSeasonsFile } from '@/utils/careerSeasons';
import { normalizeName, usePlayerExtras, type PlayerStints } from '@/utils/playerExtras';
import { findNFLTeam } from '@/utils/nflTeams';
import { displayName } from '@/utils/displayName';

export interface StatDef {
  key: string;
  label: string;
  unit: string;
  /** (position group, field) pairs summed for a player at that group */
  fields: Partial<Record<string, string[]>>;
}
export const STATS: StatDef[] = [
  { key: 'pass', label: 'Passing yards', unit: 'yds', fields: { QB: ['yds'] } },
  { key: 'rush', label: 'Rushing yards', unit: 'yds', fields: { RB: ['ryds'], QB: ['ryds'] } },
  { key: 'rec', label: 'Receiving yards', unit: 'yds', fields: { WR: ['yds'], TE: ['yds'], RB: ['recyds'] } },
  { key: 'sck', label: 'Sacks', unit: 'sacks', fields: { DEF: ['sck'] } },
  { key: 'int', label: 'Interceptions', unit: 'INT', fields: { DEF: ['int'] } },
];
const GROUP: Record<string, string> = { QB: 'QB', RB: 'RB', WR: 'WR', TE: 'TE', OL: 'OL', DL: 'DEF', LB: 'DEF', DB: 'DEF' };

export interface Leader {
  player: Player;
  value: number;
}
/** Club (nickname) → stat key → the club's top three */
export type Board = Map<string, Map<string, Leader[]>>;

/** The club a player was with in a season, from his stints; null when two clubs overlap that year (a mid-season move) or none. */
const clubIn = (st: PlayerStints | undefined, year: number): string | null => {
  if (!st) return null;
  const hit = new Set(st.stints.filter((s) => s.from <= year && year <= s.to).map((s) => findNFLTeam(s.team)?.name ?? s.team));
  return hit.size === 1 ? [...hit][0] : null;
};

/**
 * Per club, per stat: each player's total with that club, the change in his season-end career totals over the seasons he
 * spent there (his stints; a season split between two clubs is left out). The first recorded season end is only a
 * baseline (his career to date), so boards count from the season after it.
 */
const buildBoards = (data: CareerSeasonsFile, league: Player[], stints: Record<string, PlayerStints>, last: number): Board => {
  const board: Board = new Map();
  league.forEach((p) => {
    if (p.isRealLegend) return;
    const group = GROUP[p.position];
    if (!group) return;
    const key = `${p.position}:${displayName(p.name)}`;
    const totals = new Map<string, Map<string, number>>();
    const add = (club: string, stat: string, d: number) => {
      if (d <= 0) return;
      const m = totals.get(club) ?? new Map<string, number>();
      m.set(stat, (m.get(stat) ?? 0) + d);
      totals.set(club, m);
    };
    const rec = data.players[key];
    const st = stints[normalizeName(p.name)];
    const names = data.fields[group];
    if (rec && st && names) {
      rec.rows.forEach((row, i) => {
        const year = rec.from + i;
        if (!row || year > last) return;
        const prev = i === 0 ? null : rec.rows[i - 1];
        if (i === 0 || !prev) return;
        const club = clubIn(st, year);
        if (!club) return;
        STATS.forEach((s) =>
          s.fields[group]?.forEach((f) => {
            const at = names.indexOf(f);
            if (at < 0) return;
            const now = (row[5 + at] as number | null) ?? 0;
            const before = (prev[5 + at] as number | null) ?? 0;
            add(club, s.key, now - before);
          }),
        );
      });
    }
    totals.forEach((m, club) =>
      m.forEach((value, stat) => {
        const cm = board.get(club) ?? new Map<string, Leader[]>();
        cm.set(stat, [...(cm.get(stat) ?? []), { player: p, value }]);
        board.set(club, cm);
      }),
    );
  });
  board.forEach((cm) => cm.forEach((l, k) => cm.set(k, l.sort((a, b) => b.value - a.value).slice(0, 3))));
  return board;
};

/** Franchise boards for the whole league (null while the files load). Shared by Teams › Franchise leaders and the club page. */
export const useFranchiseBoards = (league: Player[]): { board: Board | null; from: number; to: number } => {
  const data = useCareerSeasons();
  const extras = usePlayerExtras();
  const board = useMemo(
    () => (data ? buildBoards(data, league, extras.stints, data.seasons[data.seasons.length - 1]) : null),
    [data, league, extras.stints],
  );
  return { board, from: data?.seasons[1] ?? 0, to: data?.seasons[data.seasons.length - 1] ?? 0 };
};
