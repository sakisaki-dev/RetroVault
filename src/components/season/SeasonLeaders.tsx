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
import { RaceBody, type PlayerLookup } from './LivePanels';
import type { AwardRace } from '@/utils/seasonLive';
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
  { id: 'opoy', label: 'Offensive POY' },
  { id: 'dpoy', label: 'Defensive POY' },
  { id: 'sbmvp', label: 'Super Bowl MVP' },
  { id: 'oroy', label: 'Offensive ROY' },
  { id: 'droy', label: 'Defensive ROY' },
];
const TAB: Record<string, string> = { mvp: 'MVP', opoy: 'OPOY', dpoy: 'DPOY', sbmvp: 'SB MVP', oroy: 'OROY', droy: 'DROY' };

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

export const SeasonLeaders = ({ season, inProgress, races, lookup, weeksPlayed = 0, final = false }: { season: number; inProgress: boolean; races?: AwardRace[]; lookup?: PlayerLookup; weeksPlayed?: number; final?: boolean }) => {
  const arrive = useArrive<HTMLDivElement>();
  const board = useSeasonBoard(season);
  const [group, setGroup] = useState<(typeof GROUPS)[number]['id']>('pass');
  const [award, setAward] = useState<string | null>(null);
  // one tab per award that has a winner or a race (race data exists for the save's own season only)
  // when the board's newest season end is older than this season (the save's season in progress) its winners are last
  // season's, so the stadium shows the race's current leader instead
  const tabs = useMemo(
    () =>
      AWARDS.map((a) => {
        const race = races?.find((r) => r.id === a.id);
        const lead = race?.rows[0]?.entry;
        const stale = board?.through !== season;
        const wins: AwardWin[] = stale ? (lead ? [{ k: lead.key, n: lead.name, pos: lead.pos, team: lead.team }] : []) : board?.awards[a.id] ?? [];
        return { ...a, wins, race, leading: stale };
      }).filter((a) => a.wins.length || a.race?.rows.length),
    [board, races, season],
  );
  if (board === undefined) return <FootballLoader ready={false} minHeight={520} what="the season leaders" label="Leaders" />;
  if (!board) return null;
  const stats = INK_STATS.filter((s) => s.group === group && board.leaders[s.id]?.length);
  const cur = tabs.find((a) => a.id === award) ?? tabs[0];
  const lead = cur?.wins[0]?.team ?? cur?.race?.rows[0]?.entry.team ?? board.leaders.pyds?.[0]?.[3];
  return (
    <div ref={arrive} id="season-leaders" className="sx-block sl">
      <SectionTitle kicker={inProgress ? `Through Y${board.through}` : 'Season end'} glyph={Star}>
        {tabs.length ? 'Leaders and awards' : 'Leaders'}
      </SectionTitle>
      {cur ? (
        <>
          <ArcadeToggle label="Award" size="sm" fill value={cur.id} onChange={(v) => setAward(String(v))} options={tabs.map((a) => ({ value: a.id, label: TAB[a.id] }))} />
          <div key={cur.id} className="space-y-3">
            {cur.wins.length > 0 && (
              <PodiumStage team={lead ? clubOf(lead) : ''}>
                <Reveal as="ul" className="sl-awards" aria-label="Award winners">
                  {cur.wins.map((w, i) => (
                    <AwardPlate key={`${cur.id}-${w.n}`} kind={cur.id} label={cur.leading ? `${cur.label} · leader` : cur.label} w={w} i={i} />
                  ))}
                </Reveal>
              </PodiumStage>
            )}
            {cur.race && lookup && <RaceBody race={cur.race} lookup={lookup} weeksPlayed={weeksPlayed} final={final} />}
          </div>
        </>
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
