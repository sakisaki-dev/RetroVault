import { useEffect, useState } from 'react';
import { isInLeague } from '@/components/InLeague';
import { loadLiveSeason, ROOKIE_AGE } from '@/utils/seasonLive';
import type { Player } from '@/types/player';

/**
 * Rookies (owner: "give the rookies a little rookie badge"): players in their first season. The game brings rookies in at
 * 21 (docs/GAME_MECHANICS.md), so a rookie is an active league player whose age in the imported save (save_state.json)
 * is 21 or less. "POS:Name" keys; empty until the save has loaded, and nothing without a save.
 */
let rookies: Set<string> | null | undefined;
let job: Promise<Set<string> | null> | null = null;
const load = () =>
  (job ??= loadLiveSeason().then(
    (s) => (rookies = s ? new Set(Object.entries(s.players).filter(([, v]) => v.age <= ROOKIE_AGE).map(([k]) => k)) : null),
  ));

type Who = Pick<Player, 'position' | 'name' | 'status' | 'team'> & { isRealLegend?: boolean };

export const useIsRookie = (p: Who | null | undefined): boolean => {
  const [set, setSet] = useState(rookies);
  useEffect(() => {
    if (rookies !== undefined) return void setSet(rookies);
    let alive = true;
    load().then((r) => alive && setSet(r));
    return () => {
      alive = false;
    };
  }, []);
  return !!p && !!set && isInLeague(p) && set.has(`${p.position}:${p.name}`);
};
