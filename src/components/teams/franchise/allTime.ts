import { useMemo } from 'react';
import { scheduleSeasons, useSchedule } from '@/utils/schedule';

export interface AllTimeRecord {
  w: number;
  l: number;
  t: number;
  /** Always 0 in this edition (the weekly scores hold no postseason field); the UI hides it */
  playoffs: number;
  /** Seasons counted */
  seasons: number;
}
/** One club's one season, for the dynasty runs */
export interface ClubSeason {
  season: number;
  w: number;
  l: number;
  t: number;
  playoff: boolean;
  champion: boolean;
}
export interface AllTime {
  /** Club (nickname) → regular-season record over every season with weekly scores */
  byClub: Map<string, AllTimeRecord>;
  /** Club (nickname) → every such season, oldest first */
  seasons: Map<string, ClubSeason[]>;
  from: number;
  to: number;
}

/** seasonLabel: this league's seasons are "Y98" */
export const seasonLabel = (n: number | string): string => `Y${String(n).replace(/^Y/, '')}`;

/**
 * Every franchise's regular-season record over the seasons that have weekly scores (schedule.json: the league's
 * standings tables), summed. The champion flag is the season's Super Bowl winner (the caller's list, every year). No
 * postseason field is kept, so playoff trips are not counted.
 */
export const useAllTimeRecords = (champions?: Map<number, string>): AllTime | null => {
  const schedule = useSchedule();
  return useMemo(() => {
    if (!schedule) return null;
    const list = scheduleSeasons(schedule);
    if (!list.length) return null;
    const byClub = new Map<string, AllTimeRecord>();
    const seasons = new Map<string, ClubSeason[]>();
    list.forEach((f) => {
      f.table.forEach((r) => {
        const c = byClub.get(r.team) ?? { w: 0, l: 0, t: 0, playoffs: 0, seasons: 0 };
        c.w += r.w;
        c.l += r.l;
        c.t += r.t;
        c.seasons += 1;
        byClub.set(r.team, c);
        const l = seasons.get(r.team) ?? [];
        const year = Number(f.season.replace(/\D/g, ''));
        l.push({ season: year, w: r.w, l: r.l, t: r.t, playoff: false, champion: champions?.get(year) === r.team });
        seasons.set(r.team, l);
      });
    });
    seasons.forEach((l) => l.sort((a, b) => a.season - b.season));
    const years = list.map((f) => Number(f.season.replace(/\D/g, '')));
    return { byClub, seasons, from: Math.min(...years), to: Math.max(...years) };
  }, [schedule, champions]);
};

export const recordLine = (r: { w: number; l: number; t: number }) => `${r.w}-${r.l}${r.t ? `-${r.t}` : ''}`;
export const winPct = (r: { w: number; l: number; t: number }) => (r.w + r.t / 2) / Math.max(1, r.w + r.l + r.t);
export const pctText = (p: number) => `.${String(Math.round(p * 1000)).padStart(3, '0')}`;
