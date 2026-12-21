import { Star } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { InfoTip } from '@/components/ui/InfoTip';
import { cn } from '@/lib/utils';
import { displayName } from '@/utils/displayName';
import { findNFLTeam } from '@/utils/nflTeams';
import TeamLogo from '@/components/timeline/TeamLogo';
import { ArcadeToggle, ClubStrip, PixelIcon, clubVars } from '@/components/arcade';
import FootballLoader from '@/components/motion/FootballLoader';
import { Reveal, stag, useArrive } from '@/components/motion/Reveal';
import CountUp from '@/components/brand/CountUp';
import { LEADER_STATS as INK_STATS, useSeasonBoard, type AwardWin, type LeaderRow } from '@/utils/seasonBoards';
import { PlayerHit, PodiumStage, StarSprite } from './NflSeasonExtras';
import { SectionTitle } from './SeasonGames';
import './seasonLeaders.css';

/**
 * Season page, Leaders and awards (src/utils/seasonBoards.ts, from the season-end career lines): the season's award
 * winners standing on the stadium, then top-5 boards of career totals as of the season's end.
 */

const cv = (club?: string | null) => clubVars(club) as CSSProperties;
const clubOf = (a: string) => findNFLTeam(a)?.name ?? a;

const AWARDS: { id: string; label: string }[] = [
  { id: 'mvp', label: 'MVP' },
  { id: 'sbmvp', label: 'Super Bowl MVP' },
  { id: 'opoy', label: 'Offensive POY' },
  { id: 'dpoy', label: 'Defensive POY' },
];

const GROUPS = [
  { id: 'pass', label: 'Passing' },
  { id: 'rush', label: 'Rushing' },
  { id: 'rec', label: 'Receiving' },
  { id: 'def', label: 'Defense' },
] as const;

const AwardPlate = ({ kind, label, w, i }: { kind: string; label: string; w: AwardWin; i: number }) => (
  <li className="sl-award mo-pop" style={stag(i, 70)}>
    <PlayerHit name={w.n} pos={w.pos} playerKey={w.k} className="sl-award__hit" style={cv(w.team)}>
      <span className="sl-award__fig">
        <StarSprite name={w.n} pos={w.pos} team={w.team} size="m" celebrate={kind === 'mvp' || kind === 'sbmvp'} />
      </span>
      <span className={cn('sl-plate', kind === 'mvp' && 'sl-plate--gold')}>
        <span className="sl-plate__kick">
          <PixelIcon name={kind === 'mvp' ? 'crown' : kind === 'sbmvp' ? 'trophy' : 'star'} size={11} />
          {label}
        </span>
        <span className="sl-plate__name">{displayName(w.n)}</span>
        <span className="sl-plate__sub">
          <TeamLogo team={w.team} decorative className="h-4 w-4" />
          {w.pos} · {findNFLTeam(w.team)?.name ?? w.team}
        </span>
      </span>
    </PlayerHit>
  </li>
);

const Board = ({ stat, rows, i }: { stat: string; rows: LeaderRow[]; i: number }) => {
  const meta = INK_STATS.find((s) => s.id === stat)!;
  const top = Math.max(1, ...rows.map((r) => Math.abs(r[4])));
  return (
    <section className="sl-board mo-rise" style={stag(i, 60)} aria-label={`${meta.label} leaders`}>
      <h4 className="sl-board__head" style={cv(rows[0]?.[3] ? clubOf(rows[0][3]) : null)}>
        <span>{meta.label}</span>
        <small>Top 5</small>
      </h4>
      <ol className="sl-board__rows">
        {rows.map(([k, name, pos, club, v, g], r) => (
          <li key={`${name}-${r}`} className={cn('sl-row mo-rise', r === 0 && 'is-lead')} style={stag(r + 1, 70)}>
            <span className="sl-row__rank">{r + 1}</span>
            <PlayerHit name={name} pos={pos} playerKey={k} className="sl-row__who">
              <span className="sl-row__sprite">
                <StarSprite name={name} pos={pos} team={clubOf(club)} size="s" kind="bust" />
              </span>
              <ClubStrip club={clubOf(club)} size="sm">
                {displayName(name)}
              </ClubStrip>
            </PlayerHit>
            <span className="sl-row__val" title={`${g} career games`}>
              <CountUp value={v} id={`${stat}-${r}`} />
            </span>
            <span className="sl-row__bar" style={cv(clubOf(club))} aria-hidden>
              <i className="mo-grow" style={{ width: `${Math.max(6, (Math.abs(v) / top) * 100)}%`, ['--i' as string]: r + 2 }} />
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
};

export const SeasonLeaders = ({ season, inProgress }: { season: number; inProgress: boolean }) => {
  const arrive = useArrive<HTMLDivElement>();
  const board = useSeasonBoard(season);
  const [group, setGroup] = useState<(typeof GROUPS)[number]['id']>('pass');
  const wins = useMemo(() => AWARDS.flatMap((a) => (board?.awards[a.id] ?? []).map((w) => ({ ...a, w }))), [board]);
  if (board === undefined) return <FootballLoader ready={false} minHeight={520} what="the season leaders" label="Leaders" />;
  if (!board) return null;
  const stats = INK_STATS.filter((s) => s.group === group && board.leaders[s.id]?.length);
  const lead = wins[0]?.w.team ?? board.leaders.pyds?.[0]?.[3];
  return (
    <div ref={arrive} id="season-leaders" className="sx-block sl">
      <SectionTitle kicker={inProgress ? `Through Y${board.through}` : 'Season end'} glyph={Star}>
        {wins.length ? 'Leaders and awards' : 'Leaders'}
      </SectionTitle>
      {wins.length > 0 ? (
        <PodiumStage team={wins[0].w.team ? clubOf(wins[0].w.team) : ''}>
          <Reveal as="ul" className="sl-awards" aria-label="Award winners">
            {wins.map(({ id, label, w }, i) => (
              <AwardPlate key={`${id}-${w.n}`} kind={id} label={label} w={w} i={i} />
            ))}
          </Reveal>
        </PodiumStage>
      ) : null /* no awards yet: nothing to show (owner, UX audit 1.13: hide empty panels) */}
      <div className="sl-tabs">
        <ArcadeToggle label="Stat group" size="sm" value={group} onChange={(v) => setGroup(v as typeof group)} options={GROUPS.map((g) => ({ value: g.id, label: g.label }))} />
        <span className="sx-note">Career totals through Y{board.through}<InfoTip>This edition keeps no single-season stats, so a board ranks each player&rsquo;s career total as of that season&rsquo;s end. Awards are seasons his career count rose.</InfoTip></span>
      </div>
      <Reveal className="sl-boards" key={group} style={{ ['--n' as string]: stats.length }}>
        {stats.map((s, i) => (
          <Board key={s.id} stat={s.id} rows={board.leaders[s.id]} i={i} />
        ))}
      </Reveal>
    </div>
  );
};

export default SeasonLeaders;
