import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Briefcase } from 'lucide-react';
import { useLeague } from '@/context/LeagueContext';
import type { Player } from '@/types/player';
import { useLeagueContent } from '@/utils/leagueContent';
import { editionRotate } from '@/utils/edition';
import { useCurrentClub } from '@/utils/club';
import { findNFLTeam } from '@/utils/nflTeams';
import { useJerseyNumbers } from '@/utils/jerseys';
import {
  buildCabinet,
  buildCoachFacts,
  buildNemeses,
  buildResume,
  buildStints,
  seasonRows,
} from '@/utils/frontOffice';
import { usePlayerExtras } from '@/utils/playerExtras';
import PlayerDetailCard from '@/components/PlayerDetailCard';
import CoachHeader from '@/components/frontoffice/CoachHeader';
import AdvancedStats from '@/components/frontoffice/AdvancedStats';
import SeasonLog from '@/components/frontoffice/SeasonLog';
import SyncPanel from '@/components/frontoffice/SyncPanel';
import { buildCoachAnalytics } from '@/utils/coachAnalytics';
import FranchiseHistory from '@/components/frontoffice/FranchiseHistory';
import TrophyCabinet from '@/components/frontoffice/TrophyCabinet';
import RivalsPanel from '@/components/frontoffice/RivalsPanel';
import ClubOffice from '@/components/frontoffice/ClubOffice';
import '@/components/frontoffice/frontoffice.css';
import '@/components/frontoffice/foMotion.css';
import '@/components/frontoffice/foColor.css';
import { PageTabBar, PageTabs, type PageTab } from '@/components/nav/PageTabs';
import { useSwipeTabs } from '@/hooks/useSwipeTabs';
import { useSlideDir } from '@/hooks/useSlideDir';
import PixelLoader from '@/components/ui/PixelLoader';
import { useDeferredStage } from '@/hooks/useDeferredStage';

/** The current club's primary as an HSL triplet, lifted so it reads on the dark page (near-black clubs borrow their secondary). */
const clubTriplet = (club: string | null): string => {
  const t = club ? findNFLTeam(club) : null;
  if (!t) return '43 100% 58%';
  const pick = (c: string) => c.split(' ').map((x) => parseFloat(x));
  let [h, sat, l] = pick(t.primaryColor);
  if (l <= 14) [h, sat, l] = pick(t.secondaryColor);
  return `${h} ${Math.min(Math.max(sat, 45), 90)}% ${Math.min(Math.max(l, 52), 66)}%`;
};

/** The page's views, one section each; linkable as #office?v=numbers */
type OfficePane = 'office' | 'trophies' | 'numbers' | 'clubs' | 'rivals';
const OFFICE_PANES: readonly OfficePane[] = ['office', 'trophies', 'numbers', 'clubs', 'rivals'];
const hashOfficePane = (): OfficePane | null => {
  const h = window.location.hash;
  if (!/^#\/?office\b/i.test(h)) return null;
  const v = new URLSearchParams(h.split('?')[1] ?? '').get('v') as OfficePane | null;
  return v && OFFICE_PANES.includes(v) ? v : null;
};
const writeOfficePane = (pane: OfficePane) => {
  const h = window.location.hash;
  if (!/^#\/?office\b/i.test(h)) return;
  const [path, query] = h.split('?');
  const q = new URLSearchParams(query ?? '');
  if (pane === 'office') q.delete('v');
  else q.set('v', pane);
  const qs = q.toString();
  const next = `${path}${qs ? `?${qs}` : ''}`;
  if (next !== h) window.history.replaceState(window.history.state, '', next);
};

const FrontOfficeTab = () => {
  const club = useCurrentClub();
  const clubVar = useMemo(() => ({ ['--fo-club' as string]: clubTriplet(club) }) as React.CSSProperties, [club]);
  const { content, loading } = useLeagueContent();
  const { getAllPlayers } = useLeague();
  const players = useMemo(() => getAllPlayers(), [getAllPlayers]);
  const { numberFor } = useJerseyNumbers();
  const extras = usePlayerExtras();
  const [selected, setSelected] = useState<Player | null>(null);
  // The coach's header and the tab bar open with the page; the chosen tab's section follows one frame later. Only that
  // one section is ever mounted (the whole page in one commit was a 1 s task on a phone).
  const { stage } = useDeferredStage(!loading && !!content, 1);
  const [pane, setPaneState] = useState<OfficePane>(() => hashOfficePane() ?? 'office');
  const barRef = useRef<HTMLDivElement | null>(null);
  const swipeRef = useRef<HTMLDivElement | null>(null);
  // a tab tap from further down the page lands at the top of the new view, under the bar
  const pickPane = useCallback((p: OfficePane) => {
    setPaneState(p);
    writeOfficePane(p);
    const bar = barRef.current;
    if (!bar) return;
    const top = bar.getBoundingClientRect().top + window.scrollY - (parseFloat(getComputedStyle(bar).top) || 0);
    if (window.scrollY > top + 2) window.scrollTo({ top, behavior: 'auto' });
  }, []);
  useEffect(() => {
    const onHash = () => {
      const p = hashOfficePane();
      if (p) setPaneState(p);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const model = useMemo(() => {
    if (!content) return null;
    const resume = buildResume(content);
    const rows = seasonRows(content);
    const stints = buildStints(content, resume, players, extras.stints);
    return {
      resume,
      rows,
      seasonByYear: new Map(rows.map((r) => [r.year, r])),
      facts: buildCoachFacts(rows),
      analytics: buildCoachAnalytics(rows, stints, content.coach),
      stints,
      shelves: buildCabinet(resume),
      nemeses: buildNemeses(resume),
    };
  }, [content, players, extras.stints]);

  const paneValues = useMemo(
    () => OFFICE_PANES.filter((v) => (v !== 'numbers' || !!(content?.coach && model?.facts && model.analytics)) && (v !== 'rivals' || !!content?.rivalries.length)),
    [content, model],
  );
  const shownPane = paneValues.includes(pane) ? pane : 'office';
  const paneDir = useSlideDir(paneValues.indexOf(shownPane));
  useSwipeTabs({ ref: swipeRef, values: paneValues, value: shownPane, onChange: pickPane });

  if (loading) {
    return <PixelLoader label="Office" what="the front office" minHeight="60vh" className="container justify-start pt-[14vh]" />;
  }

  if (!content || !model || !model.resume.appearances) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-3 px-4 py-20 text-center">
        <Briefcase className="h-12 w-12 text-primary" aria-hidden="true" />
        <h1 className="font-display text-3xl font-bold uppercase">The Front Office is empty</h1>
        <p className="text-sm text-muted-foreground">
          Load league history (Super Bowls with your results) on the Timeline tab to build your coaching résumé.
        </p>
      </div>
    );
  }

  const { resume, rows, seasonByYear, facts, analytics, stints, shelves, nemeses } = model;
  const coach = content.coach;
  const paneTabs: PageTab<OfficePane>[] = [
    { value: 'office', label: 'Office', sub: resume.season ? `Y${resume.season}` : undefined },
    { value: 'trophies', label: 'Trophies', sub: `${resume.wins} ${resume.wins === 1 ? 'title' : 'titles'}` },
    ...(coach && facts && analytics ? [{ value: 'numbers' as const, label: 'Numbers', sub: `${facts.seasons} szn` }] : []),
    { value: 'clubs', label: 'Clubs', sub: `${stints.length} ${stints.length === 1 ? 'stint' : 'stints'}` },
    ...(content.rivalries.length > 0 ? [{ value: 'rivals' as const, label: 'Rivals', sub: String(content.rivalries.length) }] : []),
  ];
  const franchiseCount = rows.length ? new Set(stints.map((s) => s.team)).size : resume.franchises.length;

  return (
    <div data-mo-stack style={clubVar} className="rv-load-in container mx-auto space-y-8 px-4 py-6 sm:space-y-10 sm:py-8">
      <CoachHeader resume={resume} franchiseCount={franchiseCount} stintCount={stints.length} coach={coach} facts={facts} />
      <PageTabBar barRef={barRef} className="fo-tabbar">
        <PageTabs<OfficePane> label="Front Office views" value={shownPane} onChange={pickPane} tabs={paneTabs} />
      </PageTabBar>
      <div ref={swipeRef} key={shownPane} data-view-dir={paneDir || undefined} className="rv-view-in space-y-8 sm:space-y-10">
        {stage >= 1 && shownPane === 'office' && (
          <>
            <ClubOffice players={players} onPlayerSelect={setSelected} coachName={coach?.name} />
            <SyncPanel />
          </>
        )}
        {stage >= 1 && shownPane === 'trophies' && <TrophyCabinet shelves={shelves} seasonByYear={rows.length ? seasonByYear : undefined} />}
        {stage >= 1 && shownPane === 'numbers' && coach && facts && analytics && <AdvancedStats analytics={analytics} facts={facts} coach={coach} rows={rows} />}
        {stage >= 1 && shownPane === 'clubs' && (
          <>
            <FranchiseHistory stints={stints} onPlayerSelect={setSelected} numberFor={numberFor} />
            {rows.length > 0 && <SeasonLog rows={rows} games={resume.games} />}
          </>
        )}
        {stage >= 1 && shownPane === 'rivals' && content.rivalries.length > 0 && (
          <RivalsPanel rivalries={editionRotate(content.rivalries, content.edition, 'fo-rivals')} resume={resume} />
        )}
      </div>
      <PlayerDetailCard player={selected} onClose={() => setSelected(null)} />
    </div>
  );
};

export default FrontOfficeTab;
