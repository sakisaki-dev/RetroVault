import { useMemo, useState } from 'react';
import type { Player } from '@/types/player';
import { playerKey, seasonPlayerOf, type SeasonOvrFile } from '@/config/ovr';
import { playerSkillGrades } from '@/config/skillGrades';
import Seg from './Seg';
import DdSkills from './DdSkills';
import DdSzn, { hasSznPanel } from './DdSzn';

interface Props {
  player: Player;
  /** OVR: his career OVR */
  car: number | undefined;
  /** League players (career) */
  players: Player[];
  seasonOvr: SeasonOvrFile | null;
  onOpenPlayer: (p: Player) => void;
  /** Career OVR by key (a retiree's slot under the skill card) */
  careerOvr?: Map<string, number>;
}

/**
 * Skill ratings with a This season / Career switch (owner, 2026-11-23). Default: This season for an active player who
 * played it, Career for a retiree. The season grades rank his season's per-game rates against everyone at his position
 * who played that season (same traits, same curve); a stat the season line lacks shows "no data".
 */
const DdSkillsSwitch = ({ player, car, players, seasonOvr, onOpenPlayer, careerOvr }: Props) => {
  const key = playerKey(player);
  const line = seasonOvr?.lines?.[key];
  const hasSeason = !!line && player.status === 'Active';
  const [mode, setMode] = useState<'season' | 'career' | null>(null);
  const shown = mode ?? (hasSeason ? 'season' : 'career');

  const seasonPlayers = useMemo(() => {
    const lines = seasonOvr?.lines;
    if (!lines) return [] as Player[];
    return players.flatMap((p) => (lines[playerKey(p)] ? [seasonPlayerOf(p, lines[playerKey(p)])] : []));
  }, [players, seasonOvr]);

  const career = useMemo(() => playerSkillGrades(players, player), [players, player]);
  const seasonMe = useMemo(() => seasonPlayers.find((p) => playerKey(p) === key) ?? null, [seasonPlayers, key]);
  const season = useMemo(() => (seasonMe ? playerSkillGrades(seasonPlayers, seasonMe) : null), [seasonPlayers, seasonMe]);

  const useSeason = shown === 'season' && !!season && !!seasonMe;
  const grades = useSeason ? season! : career;
  const label = seasonOvr ? `Y${seasonOvr.season}` : 'This season';

  const scoreTile = useSeason ? hasSznPanel(player, seasonOvr) : !player.isRealLegend && !!careerOvr?.has(key);

  return (
    <div className="space-y-3">
      {hasSeason && (
        <div className="flex flex-wrap items-center gap-2">
          <Seg<'season' | 'career'>
            label="Skill ratings basis"
            items={[{ id: 'season', text: `This season (${label})` }, { id: 'career', text: 'Career' }]}
            value={useSeason ? 'season' : 'career'}
            onChange={setMode}
          />
          <p className="text-[11px] text-muted-foreground">
            {useSeason ? `${label}${seasonOvr?.live ? ' so far' : ''} · vs ${player.position}s who played it` : 'Whole career · vs every ' + player.position}
          </p>
        </div>
      )}
      <DdSkills
        player={useSeason ? seasonMe! : player}
        // the score sits on its own tile beside this one (DdSzn); the skill tile keeps the skill rating alone, so a season
        // and a career number never share a tile. A player with no score tile keeps his score here.
        ovr={scoreTile ? undefined : useSeason ? seasonOvr?.ovr[key] : car}
        ovrLabel={useSeason ? 'SZN' : 'OVR'}
        traits={grades.traits}
        overall={grades.overall}
        players={useSeason ? seasonPlayers : players}
        onOpenPlayer={(p) => onOpenPlayer(players.find((x) => playerKey(x) === playerKey(p)) ?? p)}
        below={<DdSzn player={player} players={players} seasonOvr={seasonOvr} careerOvr={careerOvr} onOpenPlayer={onOpenPlayer} scope={useSeason ? 'season' : 'career'} />}
      />
    </div>
  );
};

export default DdSkillsSwitch;
