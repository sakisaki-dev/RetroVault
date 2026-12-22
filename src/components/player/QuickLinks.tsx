import { useMemo, type ReactNode } from 'react';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { LineChart, Medal, Shield, Swords } from 'lucide-react';
import type { Player } from '@/types/player';
import { cn } from '@/lib/utils';
import { findNFLTeam } from '@/utils/nflTeams';
import { latestScheduleSeason, useSchedule } from '@/utils/schedule';
import { openClub } from '@/utils/openClub';
import { openDeepDiveAt, prefillHeadToHead } from '@/components/stats/comps/compFinderLink';
import AutoLogo from '@/components/brand/AutoLogo';
import { displayName } from '@/utils/displayName';

/** A small hover label above a bar control (portalled: the lower third clips its overflow). Touch taps act at once. */
const Tip = ({ label, children }: { label: string; children: ReactNode }) => (
  <TooltipPrimitive.Root delayDuration={120}>
    <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        side="top"
        sideOffset={6}
        className="z-[100] rounded-md border border-white/15 bg-[hsl(228_40%_8%/0.96)] px-2 py-1 font-display text-[11px] font-bold uppercase tracking-wide text-chalk shadow-lg animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-1"
      >
        {label}
        <TooltipPrimitive.Arrow className="fill-[hsl(228_40%_8%)]" width={9} height={5} />
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  </TooltipPrimitive.Root>
);

const RES_BG = { W: 'bg-[hsl(152_62%_34%)]', L: 'bg-[hsl(354_75%_46%)]', T: 'bg-white/25' } as const;
const RES_TX = { W: 'sm:text-[hsl(152_62%_52%)]', L: 'sm:text-[hsl(354_90%_66%)]', T: 'sm:text-chalk' } as const;

/**
 * The card's broadcast lower third (Retro Bowl edition): the nickname (`lead`) on the left; on the right, for an active
 * player, his club's last five regular-season results in the newest weekly scores (tap: that club's season page), and
 * icons for Career graphs and Records & awards (his Deep Dive), Compare (Head-to-Head) and his club's page. Only data
 * this site has: there are no per-player game logs or news. Phones put the icons in a thin row under the bar when a
 * nickname takes the room. No bar when there is nothing to show.
 */
const QuickLinks = ({ player, onLeave, lead }: { player: Player; onLeave: () => void; lead?: ReactNode }) => {
  const schedule = useSchedule();
  const club = player.status === 'Active' && !player.isRealLegend ? findNFLTeam(player.team) : undefined;
  const sched = schedule ? latestScheduleSeason(schedule) : null;
  const year = sched ? Number(sched.season.slice(1)) : null;
  const last5 = useMemo(() => {
    if (!club || !sched) return [];
    const abbr = club.abbreviation;
    return sched.games
      .filter((g) => g.away === abbr || g.home === abbr)
      .sort((a, b) => a.week - b.week)
      .slice(-5)
      .reverse()
      .map((g) => {
        const home = g.home === abbr;
        const pf = home ? g.homeScore : g.awayScore;
        const pa = home ? g.awayScore : g.homeScore;
        return { week: g.week, home, opp: home ? g.away : g.home, pf, pa, res: (pf > pa ? 'W' : pf < pa ? 'L' : 'T') as 'W' | 'L' | 'T' };
      });
  }, [club, sched]);

  if (player.isRealLegend) return lead ? <div className="pc-lowerthird">{lead}</div> : null;
  const go = (fn: () => void) => () => {
    onLeave();
    fn();
  };
  const hasHonours = player.rings + player.mvp + player.opoy + player.sbmvp + player.roty > 0;
  const ic =
    'grid h-7 w-7 place-items-center rounded-md border border-white/15 bg-white/[0.05] text-gold transition-colors hover:bg-white/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold max-sm:h-8 max-sm:w-8';
  const icon = (label: string, Icon: typeof Swords, fn: () => void) => (
    <Tip label={label}>
      <button type="button" className={ic} aria-label={label} onClick={go(fn)}>
        <Icon className="h-4 w-4" aria-hidden="true" />
      </button>
    </Tip>
  );
  const icons = (
    <>
      {icon('Career graphs', LineChart, () => openDeepDiveAt(player, 'dd-graphs'))}
      {hasHonours && icon('Records & awards', Medal, () => openDeepDiveAt(player, 'dd-records'))}
      {icon('Compare', Swords, () => prefillHeadToHead(player))}
      {club && icon(`${club.fullName}`, Shield, () => openClub(club.name))}
    </>
  );

  return (
    <>
      <div className="pc-lowerthird" role="group" aria-label={`${displayName(player.name)} quick links`}>
        {lead}
        <div className="ml-auto flex shrink-0 items-center gap-1 pl-2 pr-2.5 sm:gap-1.5 sm:pr-4">
          {club && last5.length > 0 && year != null && (
            <>
              <span className="mr-0.5 font-pixel text-[8px] uppercase text-white/55 sm:text-[9px]">
                {club.abbreviation} Y{year}
              </span>
              <ul className="flex items-center gap-1">
                {last5.map((g) => {
                  const t = findNFLTeam(g.opp);
                  const label = `Week ${g.week} · ${g.home ? 'vs' : '@'} ${g.opp} · ${g.res} ${g.pf}–${g.pa}`;
                  return (
                    <li key={g.week}>
                      <Tip label={label}>
                        <button
                          type="button"
                          onClick={go(() => openClub(club.name, { tab: 'season', season: year }))}
                          aria-label={label}
                          className={cn(
                            'grid h-5 min-w-5 place-items-center rounded font-display text-[11px] font-bold leading-none text-white transition-[filter] hover:brightness-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold',
                            RES_BG[g.res],
                            'sm:flex sm:h-6 sm:gap-1 sm:bg-white/[0.07] sm:px-1.5',
                          )}
                        >
                          {t && <AutoLogo src={t.logoUrl} alt="" width={16} height={16} className="hidden h-4 w-4 object-contain sm:block" />}
                          <span className={cn('px-1 sm:px-0', RES_TX[g.res])}>{g.res}</span>
                        </button>
                      </Tip>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
          <span className={cn('ml-1.5 items-center gap-1 sm:ml-2.5 sm:flex', lead ? 'hidden' : 'flex')}>{icons}</span>
        </div>
      </div>
      {lead && <div className="flex justify-end gap-1.5 px-2.5 py-1.5 sm:hidden">{icons}</div>}
    </>
  );
};

export default QuickLinks;
