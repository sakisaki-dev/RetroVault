import { useMemo, useState } from 'react';
import { CalendarRange } from 'lucide-react';
import { useLeague } from '@/context/LeagueContext';
import type { Player } from '@/types/player';
import { latestSeasonYear, useLeagueContent } from '@/utils/leagueContent';
import PlayerDetailCard from '@/components/PlayerDetailCard';
import { buildTimelineModel } from '@/components/timeline/timelineModel';
import TimelineNewsPage from '@/components/timeline/TimelineNewsPage';
import PixelLoader from '@/components/ui/PixelLoader';

/**
 * The Timeline, laid out as the NFL edition's News page (components/timeline/TimelineNewsPage.tsx): the Season Story, Hot
 * Takes, Player Tributes, The Wire and the Season Rewind as a news front with page tabs, and the era track and league
 * history under its History tab (HistoryPane.tsx).
 */
const TimelineTab = () => {
  const { content, loading, source } = useLeagueContent();
  const { getAllPlayers } = useLeague();
  const players = useMemo(() => getAllPlayers(), [getAllPlayers]);

  const model = useMemo(() => (content ? buildTimelineModel(content) : null), [content]);
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);
  // One season for the Season Story and Hot Takes. Until a pick, the latest story's season (else the latest season in the data).
  const [pickedSeason, setPickedSeason] = useState<string | null>(null);
  const shownSeason = useMemo(() => {
    if (pickedSeason) return pickedSeason;
    const stories = content?.seasonStoryIndex ?? [];
    if (stories.length) return stories[stories.length - 1].season;
    const y = latestSeasonYear(content);
    return y ? `Y${y}` : null;
  }, [pickedSeason, content]);

  if (loading) {
    return <PixelLoader label="Timeline" what="league history" minHeight="60vh" className="container justify-start pt-[14vh]" />;
  }

  if (!content || !model || (!content.eras.length && !content.superBowls.length)) {
    return (
      <div className="container mx-auto px-4 py-16 text-center">
        <CalendarRange className="mx-auto mb-4 h-12 w-12 text-muted-foreground" aria-hidden />
        <h2 className="font-display text-3xl font-bold uppercase">No league history yet</h2>
        <p className="mx-auto mt-2 max-w-md text-muted-foreground">
          Run <code>npm run rebuild</code> to generate the league history from the data.
        </p>
      </div>
    );
  }

  return (
    <>
      <TimelineNewsPage content={content} model={model} source={source} players={players} onPlayer={setSelectedPlayer} season={shownSeason} onSeason={setPickedSeason} />
      <PlayerDetailCard player={selectedPlayer} onClose={() => setSelectedPlayer(null)} />
    </>
  );
};

export default TimelineTab;
