import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Flag, History, ListOrdered, Star, TrendingUp, Trophy } from 'lucide-react';
import { PageTabBar, PageTabs, type PageTab } from '@/components/nav/PageTabs';
import { useSwipeTabs } from '@/hooks/useSwipeTabs';
import { useSlideDir } from '@/hooks/useSlideDir';
import { cn } from '@/lib/utils';
import { PixelStepper, SectionHeader } from '@/components/arcade';
import { useArrive } from '@/components/motion/Reveal';
import Later from '@/components/ui/Later';
import { useLeagueContent } from '@/utils/leagueContent';
import { SEASON_PANES, SEASON_PANE_EVENT, clearSeasonJump, goSeasonSection, hashPane, peekSeasonJump, writeHashPane, writeHashYear, type SeasonPane } from '@/utils/seasonLink';
import { reducedMotion } from '@/utils/motion';
import { FullTable, PowerLadder, SeasonJumbo } from '@/components/season/NflSeason';
import SeasonClubWall from '@/components/season/SeasonClubWall';
import SeasonLeaders from '@/components/season/SeasonLeaders';
import GameSheet from '@/components/game/GameSheet';
import { PowerAdvanced } from '@/components/teams/TeamAdvanced';
import { useLeague } from '@/context/LeagueContext';
import type { Player } from '@/types/player';
import { scheduleSeasons, useSchedule } from '@/utils/schedule';
import { SEASON_WEEKS, playedThrough, awardRaces, liveSeasonView, recordText, scheduleWeeks, seasonEntries, useLiveSchedule, useLiveSeason, type LiveSeason, type SeasonView } from '@/utils/seasonLive';
import { ClubSplits, SeasonScoreboard } from '@/components/season/SeasonScoreboard';
import { NumbersStrip, WeeklyChart } from '@/components/season/SeasonByNumbers';
import { GameLog, GameRecords, NoScores, SectionTitle } from '@/components/season/SeasonGames';
import { InjuryReport, type PlayerLookup } from '@/components/season/LivePanels';
import { HeadToHeadGrid } from '@/components/season/scheduleParts';
import PlayoffHistory from '@/components/season/PlayoffHistory';
import PlayoffSeeds from '@/components/season/PlayoffSeeds';
import { canPick } from '@/utils/playoffPicture';
import '@/components/season/season.css';
import PixelLoader from '@/components/ui/PixelLoader';
import { useTabRest } from '@/hooks/useDeferredStage';

/**
 * The Season page. Its backbone is the design that lived on the Timeline as "Season games" (scoreboard, club splits,
 * week-by-week log, by the numbers, the league table, notable games, game records), for every season with weekly
 * scores and, fed the same way, for the season in progress from the game's save. The live season adds its own
 * sections between them: the perfect-season watch, the award race, the league leaders and the injury report; the
 * all-time block adds the playoff history and head-to-head. Everything is computed from data.
 */

/** The Season page's views, one short page each (as on the NFL site: a full-width bar, swipe between them) */
const PANE_TABS: readonly PageTab<SeasonPane>[] = [
  { value: 'scores', label: 'Scores', Icon: Flag },
  { value: 'standings', label: 'Standings', short: 'Table', Icon: ListOrdered },
  { value: 'leaders', label: 'Leaders', Icon: Star },
  { value: 'playoffs', label: 'Playoffs', Icon: Trophy },
  { value: 'power', label: 'Power', Icon: TrendingUp },
  { value: 'alltime', label: 'All-time', Icon: History },
];

const keyOf = (p: Pick<Player, 'name' | 'position'>) => `${p.position}:${p.name}`;
const seasonNum = (id: string) => Number(id.replace(/\D/g, ''));

/** The live season's scoreboard kicker and its perfect-season pill (the scoreboard's own pill style). */
const liveStatus = (view: SeasonView) => {
  const l = view.live!;
  const date = l.updated ? ` · ${l.updated.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : '';
  return `Live from the save · Week ${l.week} of ${l.weeks}${date}`;
};
const perfectWatch = (s: LiveSeason, view: SeasonView) => {
  const club = s.clubs[s.club];
  if (!club || club.l !== 0 || club.t !== 0 || club.w === 0) return undefined;
  const left = view.live!.left;
  return (
    <>
      <Trophy className="h-3 w-3" aria-hidden /> Perfect season watch · {recordText(club)}
      {left > 0 ? ` · ${left} to play` : ''}
    </>
  );
};

const LiveSections = {
  /** Leaders with one tab per award; the save's own season adds each award's turf race */
  Leaders: ({ s, season, inProgress, lookup, final = false }: { s: LiveSeason; season: number; inProgress: boolean; lookup: PlayerLookup; final?: boolean }) => {
    const entries = useMemo(() => seasonEntries(s), [s]);
    const races = useMemo(() => awardRaces(s, entries), [s, entries]);
    return <SeasonLeaders season={season} inProgress={inProgress} races={races} lookup={lookup} weeksPlayed={Math.max(0, Math.min(s.week, SEASON_WEEKS + 1) - 1)} final={final} />;
  },
  Injuries: ({ s }: { s: LiveSeason }) => {
    const entries = useMemo(() => seasonEntries(s), [s]);
    return <InjuryReport entries={entries} />;
  },
};

let seasonSeen = false;

const SeasonTab = () => {
  const live = useLiveSeason();
  const liveSched = useLiveSchedule();
  const schedule = useSchedule();
  const { content } = useLeagueContent();
  const { getAllPlayers, dataVersion } = useLeague();
  const players = useMemo(() => {
    const m = new Map<string, Player>();
    getAllPlayers().forEach((p) => m.set(keyOf(p), p));
    return m;
    // dataVersion: a new league load is a new player list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getAllPlayers, dataVersion]);
  const lookup = useCallback<PlayerLookup>((k) => players.get(k), [players]);

  const past = useMemo(() => (schedule ? scheduleSeasons(schedule) : []), [schedule]);
  // once a season-complete import has written the season's weekly scores, it is a finished season, not a live one
  const liveId = live && !past.some((p) => p.season === `Y${live.season}`) ? `Y${live.season}` : null;
  const liveView = useMemo(() => (live ? liveSeasonView(live, liveSched ?? past.find((p) => p.season === `Y${live.season}`)) : null), [live, liveSched, past]);
  const options = useMemo(() => {
    const ids = past.map((p) => p.season).filter((id) => id !== liveId);
    return [...(liveId ? [liveId] : []), ...ids].sort((a, b) => seasonNum(b) - seasonNum(a));
  }, [past, liveId]);
  // a deep link, #season?y=Y95
  const [picked, setPicked] = useState<string | null>(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('y'));
  useEffect(() => {
    if (picked && options.length && !options.includes(picked)) writeHashYear('', options[0] ?? null);
  }, [picked, options]);
  const pickYear = useCallback((y: string) => {
    setPicked(y);
    writeHashYear(y, options[0] ?? null);
  }, [options]);

  // The head of the page opens with it; the sections under it follow its first frame (useTabRest)
  const restStaged = useTabRest();
  const rest = restStaged || seasonSeen;
  useEffect(() => {
    if (restStaged) seasonSeen = true;
  }, [restStaged]);
  // the Teams club wall's chip: scroll to the standings once the season has drawn
  const ready = rest && !!options.length;
  useEffect(() => {
    const j = peekSeasonJump();
    if (!j || !ready) return;
    const t = window.setTimeout(() => {
      goSeasonSection('season-standings', !reducedMotion());
      clearSeasonJump();
    }, 250);
    return () => window.clearTimeout(t);
  }, [ready]);

  const [pane, setPaneState] = useState<SeasonPane>(() => hashPane() ?? (peekSeasonJump() ? 'standings' : 'scores'));
  const paneDir = useSlideDir(PANE_TABS.findIndex((t) => t.value === pane));
  const barRef = useRef<HTMLDivElement | null>(null);
  const arrive = useArrive<HTMLDivElement>();
  const swipeRef = useRef<HTMLDivElement | null>(null);
  const setPane = useCallback((p: SeasonPane) => {
    setPaneState(p);
    writeHashPane(p);
  }, []);
  // a tab tap from further down the page lands at the top of the new view, under the bar
  const pickPane = useCallback(
    (p: SeasonPane) => {
      setPane(p);
      const bar = barRef.current;
      if (!bar) return;
      const top = bar.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(bar).top) || 0);
      if (window.scrollY > top + 2) window.scrollTo({ top, behavior: 'auto' });
    },
    [setPane],
  );
  useEffect(() => {
    const onPane = (e: Event) => {
      const p = (e as CustomEvent<SeasonPane>).detail;
      if (SEASON_PANES.includes(p)) setPane(p);
    };
    const onHash = () => {
      const p = hashPane();
      if (p) setPaneState(p);
    };
    window.addEventListener(SEASON_PANE_EVENT, onPane);
    window.addEventListener('hashchange', onHash);
    return () => (window.removeEventListener(SEASON_PANE_EVENT, onPane), window.removeEventListener('hashchange', onHash));
  }, [setPane]);
  useSwipeTabs({ ref: swipeRef, values: SEASON_PANES, value: pane, onChange: pickPane });

  if (live === undefined || liveSched === undefined || !schedule) {
    return <PixelLoader label="Season" what="the season" minHeight="60dvh" className="container justify-start pt-[14dvh]" />;
  }

  const shown = picked && options.includes(picked) ? picked : options[0] ?? null;
  const isLive = !!shown && shown === liveId && !!live && !!liveView;
  const pastSeason = past.find((p) => p.season === shown);
  // the Super Bowl (league content) and the season before's power ranks ride on the view
  const sbRow = content?.superBowls.find((sb) => `Y${sb.year}` === shown);
  const before = past.find((p) => shown && seasonNum(p.season) === seasonNum(shown) - 1);
  const extra: Pick<SeasonView, 'superBowl' | 'prevPower'> = {
    superBowl: sbRow ? { roman: sbRow.roman, winner: sbRow.winner, loser: sbRow.loser, score: sbRow.score } : undefined,
    prevPower: before ? Object.fromEntries(before.table.map((r) => [r.abbr, r.power])) : undefined,
  };
  const season: SeasonView | null = isLive ? { ...liveView!, ...extra } : pastSeason ? { ...pastSeason, weeks: scheduleWeeks(pastSeason), ...extra } : null;
  const hasAllTime = schedule.records.length > 0 || Object.keys(schedule.headToHead).length > 0 || !!live?.coachHistory?.length;
  const span = past.length ? `${past[past.length - 1].season}–${past[0].season}` : '';
  const scoredWeeks = playedThrough(season?.weeks);
  const pickable = canPick(season ?? ({ table: [] } as unknown as SeasonView));
  const tabs = PANE_TABS.filter((t) => (hasAllTime || t.value !== 'alltime') && (pickable || t.value !== 'playoffs'));
  const shownPane = tabs.some((t) => t.value === pane) ? pane : 'scores';

  return (
    <div ref={arrive} className="season rv-load-in container mx-auto space-y-4 px-4 py-4 sm:py-6">
      <section aria-labelledby="season-heading" className="sx-sec">
        <SectionHeader
          className="sx-titlerow"
          icon={Flag}
          kicker={season && !season.superBowl ? (scoredWeeks ? `In progress · after week ${scoredWeeks}` : 'In progress') : isLive ? 'Live from the save' : 'Season'}
          title={<span id="season-heading">Season {shown ?? ''}</span>}
          right={
            options.length > 1 ? (
              <PixelStepper
                label="Season"
                value={seasonNum(shown ?? options[0])}
                values={[...options].reverse().map(seasonNum)}
                format={(v) => (`Y${v}` === liveId ? `Y${v} LIVE` : `Y${v}`)}
                onChange={(v) => pickYear(`Y${v}`)}
              />
            ) : undefined
          }
        />

        {season ? (
          <>
            <PageTabBar barRef={barRef} className="sx-panebar">
              <PageTabs<SeasonPane> label="Season views" value={shownPane} onChange={pickPane} tabs={tabs} />
            </PageTabBar>
            <div ref={swipeRef} key={shownPane} data-view-dir={paneDir || undefined} className="sx-pane rv-view-in space-y-4">
              {shownPane === 'scores' && (
                <>
                  <SeasonJumbo season={season} live={isLive || !season.superBowl} />
                  {/* the coached club's season sits right under the champion banner (owner: "move this section right underneath the champion banner") */}
                  <SeasonScoreboard season={season} status={isLive ? liveStatus(season) : undefined} badge={isLive ? perfectWatch(live!, season) : undefined} />
                  <ClubSplits season={season} />
                  {rest && (
                    <>
                      <Later step={2}>
                        <GameLog season={season} />
                      </Later>
                    </>
                  )}
                </>
              )}
              {shownPane === 'standings' && (
                <>
                  <SeasonClubWall season={season} live={isLive} />
                  <Later step={1}>
                    <FullTable season={season} />
                  </Later>
                </>
              )}
              {shownPane === 'leaders' && (
                <>
                  {isLive || (live && shown === `Y${live.season}`) ? (
                    // a finished season the save still holds (pulled after its Super Bowl): its award ratings, final
                    <LiveSections.Leaders s={live!} season={seasonNum(season.season)} inProgress={!season.superBowl} lookup={lookup} final={!isLive} />
                  ) : (
                    <SeasonLeaders season={seasonNum(season.season)} inProgress={!season.superBowl} />
                  )}
                  <Later step={1}>
                    {season.league && (
                      <div className="sx-block">
                        <SectionTitle kicker="League scoring" glyph={BarChart3}>{season.season} by the numbers</SectionTitle>
                        <NumbersStrip season={season} />
                        <WeeklyChart season={season} />
                      </div>
                    )}
                  </Later>
                  {isLive && <LiveSections.Injuries s={live!} />}
                </>
              )}
              {shownPane === 'playoffs' && pickable && <PlayoffSeeds season={season} />}
              {shownPane === 'power' && (
                <>
                  <PowerLadder season={season} />
                  <Later step={1}>
                    <PowerAdvanced season={season} />
                  </Later>
                </>
              )}
              {shownPane === 'alltime' && hasAllTime && (
                <>
                  {!!live?.coachHistory?.length && <PlayoffHistory history={live.coachHistory} />}
                  <GameRecords records={schedule.records} />
                  <HeadToHeadGrid h2h={schedule.headToHead} span={span || undefined} />
                </>
              )}
            </div>
          </>
        ) : (
          <NoScores season={shown ?? 'This season'} available={options} onSeason={pickYear} />
        )}
      </section>
      <GameSheet />
    </div>
  );
};

export default SeasonTab;
