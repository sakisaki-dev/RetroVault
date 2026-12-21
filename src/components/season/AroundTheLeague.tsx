import { useState } from 'react';
import { Radio } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { RoundGame, SeasonView } from '@/utils/seasonLive';
import { WeatherIcons } from './ScoreBar';
import { ArcadeToggle, ScoreTile } from '@/components/arcade';
import { SectionTitle } from './SeasonGames';
import { openGame } from '@/components/game/GameSheet';
import { listIn } from '@/components/motion/Reveal';

/**
 * "Around the league": pick a week, see every game as the original lower-third score bar (both clubs' colours and
 * logos). Played weeks show the finals; the live season's weeks still to play show the matchups and the home
 * stadium's weather. From schedule.json's games (past) or the save's league games (live). Rules only.
 */

const GameBar = ({ g, week, coach, gameId }: { g: RoundGame; week: number; coach: boolean; gameId?: string }) => {
  const played = g.awayScore !== undefined && g.homeScore !== undefined;
  const tie = played && g.awayScore === g.homeScore;
  return (
    <li className={cn('sx-game', coach && 'is-coach')}>
      <ScoreTile
        gameId={gameId}
        away={{ club: g.away, score: g.awayScore }}
        home={{ club: g.home, score: g.homeScore }}
        footer={played ? `WEEK ${week} · FINAL${tie ? ' · TIE' : ''}` : `WEEK ${week} · TO PLAY`}
        onClick={gameId ? () => openGame(gameId) : undefined}
      />
      <div className="sx-game__meta">
        {played ? (
          <>
            <span className="tabular-nums">{g.awayScore! + g.homeScore!} pts</span>
          </>
        ) : g.weather ? <WeatherIcons w={g.weather} /> : <span>{g.away} at {g.home}</span>}
      </div>
    </li>
  );
};

const AroundTheLeague = ({ season }: { season: SeasonView }) => {
  const weeks = season.weeks ?? [];
  const lastPlayed = [...weeks].reverse().find((w) => w.games.some((g) => g.awayScore !== undefined))?.week;
  const [pick, setPick] = useState<number | null>(null);
  const week = weeks.find((w) => w.week === pick) ?? weeks.find((w) => w.week === lastPlayed) ?? weeks[weeks.length - 1];
  if (!weeks.length || !week) return null;
  return (
    <div className="sx-block">
      <SectionTitle kicker={`Week ${week.week}`} glyph={Radio} right={
        <ArcadeToggle
          label="Week"
          size="sm"
          value={week.week}
          onChange={(v) => setPick(Number(v))}
          options={weeks.map((w) => ({ value: w.week, label: String(w.week) }))}
        />
      }>Around the league</SectionTitle>
      <ul ref={listIn} className="sx-games">
        {week.games.map((g) => (
          <GameBar key={`${g.away}-${g.home}`} gameId={`${season.season}_${week.week}_${g.away}_${g.home}`} g={g} week={week.week} coach={[g.away, g.home].some((t) => t === season.coachTeam || t === season.coachAbbr)} />
        ))}
      </ul>
    </div>
  );
};

export default AroundTheLeague;
