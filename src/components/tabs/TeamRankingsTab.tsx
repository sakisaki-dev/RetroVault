import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Building2, UserX } from 'lucide-react';
import { useLeague } from '@/context/LeagueContext';
import type { Player } from '@/types/player';
import { cn } from '@/lib/utils';
import { PixelChip, PixelPanel, SectionHeader } from '@/components/arcade';
import FranchiseWall from '../teams/franchise/FranchiseWall';
import AllTimePower from '../teams/franchise/AllTimePower';
import Dynasties from '../teams/franchise/Dynasties';
import FranchiseLeaders from '../teams/franchise/FranchiseLeaders';
import SuperBowlList from '../teams/franchise/SuperBowlList';
import { GameRecords } from '../season/SeasonGames';
import { useSchedule } from '@/utils/schedule';
import '@/components/season/season.css';
import PositionBadge from '../PositionBadge';
import PlayerDetailCard from '../PlayerDetailCard';
import TeamCard from '../teams/TeamCard';
import CountUp from '../brand/CountUp';
import TeamSheet from '../teams/TeamSheet';
import { OPEN_TEAM_EVENT } from '@/utils/teamSearch';
import BannerRing from '../teams/banner/BannerRing';
import { useBannerData } from '../teams/banner/useBannerData';
import TeamAdvanced from '../teams/TeamAdvanced';
import { overallRating } from '../brand/ProPlayerBanner.utils';
import { latestSeasonYear, useLeagueContent } from '@/utils/leagueContent';
import { coachedByTeam } from '@/utils/frontOffice';
import { useOfficialOvr } from '@/utils/useOfficialOvr';
import { isHallOfFamer } from '@/config/stats';
import { buildFranchiseRecords, buildTeamSummaries } from '../teams/teamStats';
import { usePlayerExtras } from '@/utils/playerExtras';
import { buildHash, useHubRoute } from '../stats/hub/hashRoute';
import { peekProps } from '@/components/peek/peekProps';
import { openPlayerCard } from '@/utils/playerCardLink';

const TeamRankingsTab = () => {
  const { careerData, getAllPlayers, dataVersion } = useLeague();
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [allFa, setAllFa] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
  const { content } = useLeagueContent();
  const extras = usePlayerExtras();
  const officialOvr = useOfficialOvr();
  const coached = useMemo(() => coachedByTeam(content), [content]);
  const superBowls = useMemo(() => content?.superBowls ?? [], [content]);
  const lastSeason = latestSeasonYear(content);

  const league = useMemo(
    () => getAllPlayers().filter((p) => !p.isRealLegend),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [careerData, getAllPlayers, dataVersion],
  );
  const { teams, unassigned } = useMemo(() => buildTeamSummaries(league, extras.stints, superBowls), [league, extras.stints, superBowls]);
  const ovrFor = useCallback((p: Player) => overallRating(p, officialOvr), [officialOvr]);
  const records = useMemo(() => buildFranchiseRecords(teams, superBowls, ovrFor), [teams, superBowls, ovrFor]);

  const bannerData = useBannerData();
  const openSummary = teams.find((t) => t.key === openKey) ?? null;
  /*
   * The club sheet is a page in the history: opening a club pushes #stats/teams?p=<club> (Back and the phone edge swipe
   * close it and return to the Teams page where it was left), closing with the X goes Back to it. A club strip elsewhere
   * (the Season page, a game sheet) links here the same way, and the header's quick search too (utils/teamSearch.ts).
   */
  const { route, navigate } = useHubRoute();
  const wanted = route.sub === 'teams' ? route.p : undefined;
  const pushed = useRef(false);
  useEffect(() => {
    if (!wanted) {
      pushed.current = false;
      setOpenKey(null);
      return;
    }
    const hit = teams.find((t) => t.team?.name === wanted || t.label === wanted);
    if (hit) setOpenKey(hit.key);
  }, [wanted, teams]);
  // The header's quick search opens a club here even when the hash is already that club's (utils/teamSearch.ts)
  useEffect(() => {
    const on = (e: Event) => {
      const name = (e as CustomEvent<string>).detail;
      const hit = teams.find((t) => t.team?.name === name || t.label === name);
      if (hit) setOpenKey(hit.key);
    };
    window.addEventListener(OPEN_TEAM_EVENT, on);
    return () => window.removeEventListener(OPEN_TEAM_EVENT, on);
  }, [teams]);
  const openClub = useCallback(
    (key: string) => {
      setOpenKey(key);
      const hit = teams.find((t) => t.key === key);
      if (!hit) return;
      const to = { tab: 'career', sub: 'teams' as const, p: hit.team?.name ?? hit.label };
      if (buildHash(to) !== window.location.hash) pushed.current = true;
      navigate(to);
    },
    [teams, navigate],
  );
  const closeClub = useCallback(() => {
    setOpenKey(null);
    if (!window.location.hash.includes('?p=')) return;
    if (pushed.current) window.history.back();
    else navigate({ tab: 'career', sub: 'teams' }, { replace: true });
  }, [navigate]);
  const totals = useMemo(
    () => ({
      yourTitles: superBowls.filter((sb) => sb.yourResult === 'won').length,
      hof: league.filter(isHallOfFamer).length,
      champions: new Set(superBowls.map((sb) => sb.winner).filter(Boolean)).size,
    }),
    [superBowls, league],
  );
  const schedule = useSchedule();
  const firstSeason = superBowls.length ? Math.min(...superBowls.map((sb) => sb.year)) : 0;

  if (!careerData) {
    return (
      <div className="container py-16 text-center">
        <Building2 className="mx-auto mb-4 h-12 w-12 text-gold" aria-hidden="true" />
        <h1 className="font-display text-4xl font-extrabold uppercase">Teams</h1>
        <p className="mt-2 text-muted-foreground">Upload your league data to see every franchise and its roster.</p>
      </div>
    );
  }

  return (
    <div className="container py-6 sm:py-8 space-y-6">
      {/* Page hero: the Ring of Honor banner (plaques open the club sheet, players the player card); the plain header where it can't draw */}
      {bannerData ? (
        <BannerRing data={bannerData} onOpenClub={openClub} onOpenPlayer={(p) => openPlayerCard(`${p.position}:${p.name}`)} />
      ) : (
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <h1 className="font-display text-5xl sm:text-6xl font-extrabold italic uppercase leading-none">Teams</h1>
          <div className="flex flex-wrap gap-2">
            <span className="lamp">Franchises <b><CountUp value={teams.length} /></b></span>
            <span className="lamp">Super Bowls <b><CountUp value={superBowls.length} /></b></span>
            <span className="lamp">Champions <b><CountUp value={totals.champions} /></b></span>
          </div>
        </header>
      )}
      <p className="-mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <span>All-time franchise history{firstSeason ? ` since Y${firstSeason}` : ''}</span>
        <a
          href="#season?v=standings"
          className="inline-flex min-h-10 items-center whitespace-nowrap rounded-md border border-gold/50 bg-gold/10 px-3 font-display text-sm font-bold uppercase tracking-wide text-gold no-underline hover:bg-gold/20"
        >
          {lastSeason ? `Y${lastSeason}` : 'This season'} standings on Season →
        </a>
      </p>

      {/* The franchise wall and the all-time power ladder, then champions, dynasties, franchise leaders and each club's progression */}
      {teams.length > 0 && <FranchiseWall teams={teams} records={records} onOpen={openClub} />}
      {teams.length > 0 && <AllTimePower teams={teams} records={records} onOpen={openClub} />}
      {superBowls.length > 0 && <SuperBowlList superBowls={superBowls} />}
      <Dynasties />
      {teams.length > 0 && <FranchiseLeaders teams={teams} league={league} />}
      <TeamAdvanced />
      {!!schedule?.records.length && (
        <section aria-labelledby="alltime-heading" className="season">
          <span id="alltime-heading" className="sr-only">All-time game records</span>
          <GameRecords records={schedule.records} title="All-time game records" />
        </section>
      )}
      {teams.length === 0 && (
        <div className="glass-card p-6 text-sm text-muted-foreground">
          No players have a team yet. Add a <span className="font-mono text-foreground">Team</span> column to your sheet, or set a team from a player's edit dialog.
        </div>
      )}

      {/* Players with no club in the league sheet (free agents) */}
      {unassigned.length > 0 && (
        <PixelPanel as="section" aria-labelledby="unassigned-heading">
          <SectionHeader kicker={`${unassigned.length} players`} title={<span id="unassigned-heading">Free agents</span>} />
          <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {[...unassigned]
              .sort((a, b) => (b.careerLegacy || 0) - (a.careerLegacy || 0))
              .slice(0, allFa ? undefined : 12)
              .map((p) => (
                <li key={`${p.name}-${p.position}`}>
                  <button
                    type="button"
                    {...peekProps(p)}
                    onClick={() => setSelectedPlayer(p)}
                    className="flex w-full items-center gap-3 border-2 border-[hsl(var(--line)/0.7)] bg-card px-3 py-2 text-left hover:border-gold/70"
                  >
                    <PositionBadge position={p.position} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{p.name}</span>
                      <span className="block text-xs text-muted-foreground">{p.games} GP</span>
                    </span>
                    <span className="font-mono text-sm tabular-nums text-muted-foreground">
                      {Math.round(p.careerLegacy || 0).toLocaleString()}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
          {unassigned.length > 12 && (
            <PixelChip className="mt-3" pressed={allFa} aria-expanded={allFa} onClick={() => setAllFa((v) => !v)}>
              {allFa ? 'Show the top 12' : `Show all ${unassigned.length}`}
            </PixelChip>
          )}
        </PixelPanel>
      )}

      <TeamSheet
        summary={openSummary}
        record={openSummary ? records.get(openSummary.key) : undefined}
        coached={openSummary ? coached.get(openSummary.team?.id ?? openSummary.label) : undefined}
        league={league}
        ovrFor={ovrFor}
        onClose={closeClub}
      />
      <PlayerDetailCard player={selectedPlayer} onClose={() => setSelectedPlayer(null)} />
    </div>
  );
};

export default TeamRankingsTab;
