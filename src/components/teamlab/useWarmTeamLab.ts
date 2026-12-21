import { useEffect } from 'react';
import { useLeague } from '@/context/LeagueContext';
import { useGamePool } from '@/utils/useOfficialOvr';
import { usePlayerExtras } from '@/utils/playerExtras';
import { useCurrentClub } from '@/utils/club';
import { whenFree } from '@/utils/quiet';

const idle = (run: () => void, timeout: number) => {
  // (a pack opening holds warm-up work: whenFree, utils/quiet.ts)
  const cb = () => whenFree(run);
  const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (h: number) => void };
  if (w.requestIdleCallback) {
    const h = w.requestIdleCallback(cb, { timeout });
    return () => w.cancelIdleCallback?.(h);
  }
  const t = window.setTimeout(cb, 1200);
  return () => window.clearTimeout(t);
};

/**
 * Builds the Team Lab's engine context (every league player profiled) and the dynasty presets in idle slots once the league and
 * ratings are in, so the first open of the Team Lab finds them ready (it was ~0.3 s of the tab's first render on a phone). Mount
 * once, in the header. The lab's code is fetched here, lazily, so it stays out of the first-load bundle.
 */
export const useWarmTeamLab = () => {
  const { careerData, getAllPlayers } = useLeague();
  const { legends, careerOvrMap, loaded } = useGamePool();
  const extras = usePlayerExtras();
  const club = useCurrentClub() ?? '';
  useEffect(() => {
    if (!careerData || !loaded || careerOvrMap.size === 0) return;
    let live = true;
    let stop = () => {};
    stop = idle(() => {
      void import('@/components/teamlab/useTeamLab').then((m) => {
        const league = getAllPlayers();
        if (!live || !league.length) return;
        const presets = m.warmTeamLab(league, legends, careerOvrMap, extras, club);
        stop = idle(() => live && presets(), 3000);
      });
    }, 5000);
    return () => {
      live = false;
      stop();
    };
  }, [careerData, loaded, getAllPlayers, legends, careerOvrMap, extras, club]);
};
