import { findNFLTeam } from '@/utils/nflTeams';
import type { PlayerStints } from '@/utils/playerExtras';

/** Below this credited Career Legacy a slot stays empty rather than hold a weak pick (the grade scale runs ~500 to ~13,000) */
export const DREAM_FLOOR = 2000;

const clubOf = (t: string) => findNFLTeam(t)?.name ?? t;

/**
 * How much of a player's career counts for `club`, 0 to 1. Old players often have no per-team split, so:
 * - no recorded stints, or every stint at this club: his whole career counts here (one-team career)
 * - he is best known for this club (owner fact / most rings, `signatureTeams`): whole career counts, so a star with a few
 *   late seasons elsewhere is not marked down for them
 * - exact stint years: the share of his seasons spent here
 * - several clubs with only placeholder years (`approx`): split evenly between the clubs listed, no invented seasons
 */
export const careerShareHere = (st: PlayerStints | undefined, signature: string | undefined, club: string, current?: string): number => {
  if (!st?.stints.length) return 1;
  const clubs = new Set(st.stints.map((s) => clubOf(s.team)));
  // on this club's roster now but his stints end elsewhere: the stints don't cover this club, so only a signature tie counts whole
  if (!clubs.has(club)) return current && clubOf(current) === club ? (signature && clubOf(signature) === club ? 1 : 1 / (clubs.size + 1)) : 0;
  if (clubs.size === 1) return 1;
  if (signature && clubOf(signature) === club) return 1;
  if (st.approx) return 1 / clubs.size;
  let here = 0;
  let all = 0;
  st.stints.forEach((s) => {
    const n = Math.max(1, s.to - s.from + 1);
    all += n;
    if (clubOf(s.team) === club) here += n;
  });
  return all ? here / all : 0;
};
