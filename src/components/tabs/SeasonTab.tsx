import { useCallback, useMemo, useRef, useState } from 'react';
import { BarChart3, Flag, History, ListOrdered, Star, Trophy } from 'lucide-react';
import { PageTabBar, PageTabs, type PageTab } from '@/components/nav/PageTabs';
import { useSwipeTabs } from '@/hooks/useSwipeTabs';
import { useSlideDir } from '@/hooks/useSlideDir';
import { cn } from '@/lib/utils';
import { PillScroller } from '@/components/controls';
import { useLeague } from '@/context/LeagueContext';
import type { Player } from '@/types/player';
import { scheduleSeasons, useSchedule } from '@/utils/schedule';
import { SEASON_WEEKS, awardRaces, leaderBoards, liveSeasonView, recordText, scheduleWeeks, seasonEntries, useLiveSchedule, useLiveSeason, type LiveSeason, type SeasonView } from '@/utils/seasonLive';
import { ClubSplits, SeasonScoreboard } from '@/components/season/SeasonScoreboard';
import { NotableGames, NumbersStrip, WeeklyChart } from '@/components/season/SeasonByNumbers';
import { GameLog, GameRecords, LeagueTable, NoScores, SectionTitle } from '@/components/season/SeasonGames';
import { AwardRaces, InjuryReport, Leaders, type PlayerLookup } from '@/components/season/LivePanels';
import { HeadToHeadGrid } from '@/components/season/scheduleParts';
import PlayoffHistory from '@/components/season/PlayoffHistory';
import AroundTheLeague from '@/components/season/AroundTheLeague';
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
type SeasonPane = 'scores' | 'table' | 'leaders' | 'alltime';
const PANES: readonly SeasonPane[] = ['scores', 'table', 'leaders', 'alltime'];
const PANE_TABS: readonly PageTab<SeasonPane>[] = [
  { value: 'scores', label: 'Scores', Icon: Flag },
  { value: 'table', label: 'Table', Icon: ListOrdered },
  { value: 'leaders', label: 'Leaders', Icon: Star },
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
  /** Between the game log and the league table: the award race and the leaders */
  Players: ({ s, lookup, final = false }: { s: LiveSeason; lookup: PlayerLookup; final?: boolean }) => {
    const entries = useMemo(() => seasonEntries(s), [s]);
    const races = useMemo(() => awardRaces(s, entries), [s, entries]);
    const boards = useMemo(() => leaderBoards(entries), [entries]);
    return (
      <>
        <AwardRaces races={races} lookup={lookup} weeksPlayed={Math.max(0, Math.min(s.week, SEASON_WEEKS + 1) - 1)} final={final} />
        <Leaders boards={boards} lookup={lookup} />
      </>
    );
  },
  Injuries: ({ s }: { s: LiveSeason }) => {
    const entries = useMemo(() => seasonEntries(s), [s]);
    return <InjuryReport entries={entries} />;
  },
};

const SeasonTab = () => {
  const live = useLiveSeason();
  const liveSched = useLiveSchedule();
  const schedule = useSchedule();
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
  const [picked, setPicked] = useState<string | null>(null);
  // The scoreboard and splits open with the page; the sections under them follow its first frame (useTabRest)
  const rest = useTabRest();
  const [pane, setPane] = useState<SeasonPane>('scores');
  const paneDir = useSlideDir(PANES.indexOf(pane));
  const barRef = useRef<HTMLDivElement | null>(null);
  const swipeRef = useRef<HTMLDivElement | null>(null);
  const pickPane = useCallback((p: SeasonPane) => {
    setPane(p);
    const bar = barRef.current;
    if (!bar) return;
    const top = bar.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(bar).top) || 0);
    if (window.scrollY > top + 2) window.scrollTo({ top, behavior: 'auto' });
  }, []);
  useSwipeTabs({ ref: swipeRef, values: PANES, value: pane, onChange: pickPane });

  if (live === undefined || liveSched === undefined || !schedule) {
    return <PixelLoader label="Season" what="the season" minHeight="60vh" className="container justify-start pt-[14vh]" />;
  }

  const shown = picked && options.includes(picked) ? picked : options[0] ?? null;
  const isLive = !!shown && shown === liveId && !!live && !!liveView;
  const pastSeason = past.find((p) => p.season === shown);
  const season: SeasonView | null = isLive ? liveView : pastSeason ? { ...pastSeason, weeks: scheduleWeeks(pastSeason) } : null;
  const hasAllTime = schedule.records.length > 0 || Object.keys(schedule.headToHead).length > 0 || !!live?.coachHistory?.length;
  const span = past.length ? `${past[past.length - 1].season}–${past[0].season}` : '';

  return (
    <div className="season rv-load-in container mx-auto space-y-4 px-4 py-4 sm:py-6">
      <section aria-labelledby="season-heading" className="space-y-4 rounded-xl border border-border/40 bg-card p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 id="season-heading" className="font-display text-lg font-bold uppercase tracking-wide">
              Season <span className="text-muted-foreground">{shown ?? ''}</span>
            </h1>
            <p className="text-xs text-muted-foreground">
              {isLive
                ? "The season in progress, read from the game's save: the coached club's scoreboard, the award race, the leaders and the table."
                : "Every score of the season: the coached club's scoreboard, the league by the numbers, the table and the games that stood out."}
            </p>
          </div>
          {options.length > 1 && (
            <PillScroller<string>
              label="Season"
              className="min-w-0 flex-1 sm:basis-[60%]"
              value={shown ?? options[0]}
              onChange={setPicked}
              options={options.map((id) => ({ value: id, label: id === liveId ? `${id} · live` : id }))}
            />
          )}
        </div>

        {season ? (
          <>
            <PageTabBar barRef={barRef} className="sx-panebar">
              <PageTabs<SeasonPane> label="Season views" value={pane} onChange={pickPane} tabs={hasAllTime ? PANE_TABS : PANE_TABS.slice(0, 3)} />
            </PageTabBar>
            <div ref={swipeRef} key={pane} data-view-dir={paneDir || undefined} className="sx-pane rv-view-in space-y-4">
              {pane === 'scores' && (
                <>
                  <SeasonScoreboard season={season} status={isLive ? liveStatus(season) : undefined} badge={isLive ? perfectWatch(live!, season) : undefined} />
                  <ClubSplits season={season} />
                  {rest && (
                    <>
                      <GameLog season={season} />
                      <AroundTheLeague season={season} />
                    </>
                  )}
                </>
              )}
              {pane === 'table' && rest && (
                <>
                  {season.league && (
                    <div className="space-y-2">
                      <SectionTitle icon={BarChart3}>{season.season} by the numbers</SectionTitle>
                      <NumbersStrip season={season} />
                      <WeeklyChart season={season} />
                    </div>
                  )}
                  <LeagueTable season={season} />
                </>
              )}
              {pane === 'leaders' && rest && (
                <>
                  {isLive && <LiveSections.Players s={live!} lookup={lookup} />}
                  {/* a finished season the save still holds (pulled after its Super Bowl): its award ratings and leaders, final */}
                  {!isLive && live && shown === `Y${live.season}` && <LiveSections.Players s={live} lookup={lookup} final />}
                  {!isLive && (
                    <div className="space-y-2">
                      <SectionTitle icon={Trophy}>Notable games</SectionTitle>
                      <NotableGames season={season} />
                    </div>
                  )}
                  {isLive && <LiveSections.Injuries s={live!} />}
                </>
              )}
              {pane === 'alltime' && rest && hasAllTime && (
                <>
                  {!!live?.coachHistory?.length && <PlayoffHistory history={live.coachHistory} />}
                  <GameRecords records={schedule.records} />
                  <HeadToHeadGrid h2h={schedule.headToHead} span={span || undefined} />
                </>
              )}
            </div>
          </>
        ) : (
          <NoScores season={shown ?? 'This season'} available={options} onSeason={setPicked} />
        )}
      </section>

    </div>
  );
};

export default SeasonTab;
