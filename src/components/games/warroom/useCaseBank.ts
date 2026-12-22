import { useMemo } from 'react';
import { usePlayerExtras, extrasCoreLoaded } from '@/utils/playerExtras';
import type { GamePlayer } from '../gameUtils';
import { buildBank, type Bank } from './bank';

/** The fact bank over the arcade's player pool (built in the browser from the league data once the extras are in). */
export const useCaseBank = (players: GamePlayer[], values: Map<string, number>): Bank | null => {
  const extras = usePlayerExtras();
  return useMemo(() => (extrasCoreLoaded() && players.length ? buildBank(players, values, { extras }) : null), [players, values, extras]);
};
