import type { RosterEntry } from './ClubSeasonParts';

export const ordinal = (n: number) => {
  const v = n % 100;
  return `${n}${['th', 'st', 'nd', 'rd'][(v - 20) % 10] ?? ['th', 'st', 'nd', 'rd'][v] ?? 'th'}`;
};
export const surname = (name: string) => {
  const w = name.replace(/\s+(Jr\.|Sr\.|II|III|IV|V)$/, '').split(' ');
  const i = w.findIndex((x, j) => j > 0 && /^(Van|Von|De|Del|Da|St\.)$/.test(x));
  return (i > 0 ? w.slice(i) : w.slice(-1)).join(' ');
};

/** The face of the season: the best SZN off the line (OL has no rating), then the card OVR, the skill positions */
export const coverStar = (rows: RosterEntry[]): RosterEntry | null =>
  [...rows]
    .filter((r) => r.szn != null && r.pos !== 'OL')
    .sort(
      (a, b) =>
        (b.szn ?? 0) - (a.szn ?? 0) ||
        (b.ovr ?? 0) - (a.ovr ?? 0) ||
        Number(['QB', 'RB', 'WR', 'TE'].includes(b.pos)) - Number(['QB', 'RB', 'WR', 'TE'].includes(a.pos)) ||
        a.k.localeCompare(b.k),
    )[0] ?? null;
