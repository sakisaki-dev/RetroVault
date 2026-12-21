import { useEffect, useMemo, useState } from 'react';
import { Briefcase } from 'lucide-react';
import { useLeague } from '@/context/LeagueContext';
import type { Player } from '@/types/player';
import { useLeagueContent } from '@/utils/leagueContent';
import { editionRotate } from '@/utils/edition';
import { useCurrentClub } from '@/utils/club';
import { findNFLTeam } from '@/utils/nflTeams';
import { useJerseyNumbers } from '@/utils/jerseys';
import {
  buildAchievements,
  buildCabinet,
  buildCoachFacts,
  buildNemeses,
  buildResume,
  buildStints,
  readArcadeBests,
  seasonRows,
  type ArcadeBests,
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
import Achievements from '@/components/frontoffice/Achievements';
import RivalsPanel from '@/components/frontoffice/RivalsPanel';
import ClubOffice from '@/components/frontoffice/ClubOffice';
import '@/components/frontoffice/frontoffice.css';
import '@/components/frontoffice/foMotion.css';
import '@/components/frontoffice/foColor.css';
import PixelLoader from '@/components/ui/PixelLoader';
import { useDeferredStage } from '@/hooks/useDeferredStage';

/** Arcade bests live in localStorage; re-read when another tab writes or this window regains focus. */
const useArcadeBests = (): ArcadeBests => {
  const [bests, setBests] = useState(readArcadeBests);
  useEffect(() => {
    const refresh = () => setBests(readArcadeBests());
    const onStorage = (e: StorageEvent) => (!e.key || e.key.startsWith('retroVault:games:')) && refresh();
    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return bests;
};

/** The current club's primary as an HSL triplet, lifted so it reads on the dark page (near-black clubs borrow their secondary). */
const clubTriplet = (club: string | null): string => {
  const t = club ? findNFLTeam(club) : null;
  if (!t) return '43 100% 58%';
  const pick = (c: string) => c.split(' ').map((x) => parseFloat(x));
  let [h, sat, l] = pick(t.primaryColor);
  if (l <= 14) [h, sat, l] = pick(t.secondaryColor);
  return `${h} ${Math.min(Math.max(sat, 45), 90)}% ${Math.min(Math.max(l, 52), 66)}%`;
};

const FrontOfficeTab = () => {
  const club = useCurrentClub();
  const clubVar = useMemo(() => ({ ['--fo-club' as string]: clubTriplet(club) }) as React.CSSProperties, [club]);
  const { content, loading } = useLeagueContent();
  const { getAllPlayers } = useLeague();
  const players = useMemo(() => getAllPlayers(), [getAllPlayers]);
  const { numberFor } = useJerseyNumbers();
  const arcade = useArcadeBests();
  const extras = usePlayerExtras();
  const [selected, setSelected] = useState<Player | null>(null);
  // Only the coach's header (the one block on the first screen) opens with the page; the sections below it follow one per
  // frame, top to bottom, while the page is already on screen. The whole page in one commit was a 1 s task on a phone
  // (~30,000 px of sections, most of the page's elements): the club office, then the cabinet, advanced stats, franchise
  // history and the rest each get their own task. Each is mounted a screen or more before the scroll reaches it.
  const { stage } = useDeferredStage(!loading && !!content, 5);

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

  const achievements = useMemo(
    () => (content && model ? buildAchievements(content, model.resume, players, arcade) : []),
    [content, model, players, arcade],
  );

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
  const franchiseCount = rows.length ? new Set(stints.map((s) => s.team)).size : resume.franchises.length;

  return (
    <div data-mo-stack style={clubVar} className="rv-load-in container mx-auto space-y-8 px-4 py-6 sm:space-y-10 sm:py-8">
      <CoachHeader resume={resume} franchiseCount={franchiseCount} stintCount={stints.length} coach={coach} facts={facts} />
      {stage >= 1 && <ClubOffice players={players} onPlayerSelect={setSelected} coachName={coach?.name} />}
      {stage >= 2 && <TrophyCabinet shelves={shelves} seasonByYear={rows.length ? seasonByYear : undefined} />}
      {stage >= 3 && coach && facts && analytics && <AdvancedStats analytics={analytics} facts={facts} coach={coach} rows={rows} />}
      {stage >= 4 && <FranchiseHistory stints={stints} onPlayerSelect={setSelected} numberFor={numberFor} />}
      {stage >= 5 && (
        <>
          <Achievements items={achievements} />
          {(content.rivalries.length > 0 || nemeses.length > 0) && (
            <RivalsPanel rivalries={editionRotate(content.rivalries, content.edition, 'fo-rivals')} nemeses={nemeses} resume={resume} />
          )}
          {rows.length > 0 && <SeasonLog rows={rows} games={resume.games} />}
          <SyncPanel />
        </>
      )}
      <PlayerDetailCard player={selected} onClose={() => setSelected(null)} />
    </div>
  );
};

export default FrontOfficeTab;
