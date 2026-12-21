import { useMemo, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { InfoTip } from '@/components/ui/InfoTip';
import { cn } from '@/lib/utils';
import { displayName } from '@/utils/displayName';
import { PlayerHit, StarSprite } from './NflSeasonExtras';
import TeamLogo from '@/components/timeline/TeamLogo';
import { findNFLTeam } from '@/utils/nflTeams';
import { playedThrough, seasonLead, type SeasonView } from '@/utils/seasonLive';
import { signed } from './seasonGamesUi';
import { LeagueTable, SectionTitle } from './SeasonGames';
import { useLeague } from '@/context/LeagueContext';
import { useGamePool } from '@/utils/useOfficialOvr';
import type { Player } from '@/types/player';
import { isInLeague } from '@/components/InLeague';
import { ClubStrip, LedBoard, LedDigits, PixelIcon, StadiumHeader, clubVars, type StagePlayer } from '@/components/arcade';
import { Reveal, useArrive } from '@/components/motion/Reveal';
import { useFieldArt } from '@/components/teamlab/fieldArt';
import { openClubSeason, prefetchClubSeason } from '@/utils/clubSeason';
import './sx.css';
import './power.css';
import '@/components/season/seaPhone.css';

/**
 * NFL edition Season page pieces (arcade kit, flat club colours): the season header (the leading club's stadium and
 * stars, its record on an LED board, the champion plate, AP award winners with sprites), the playoff bracket as score
 * tiles on a turf board, division boards and the power ladder with movement against the season before. All rules over
 * the per-season schedule file.
 */

const nick = (team: string) => findNFLTeam(team)?.name ?? team;
const cv = (club?: string | null) => clubVars(club) as CSSProperties;

const CONFETTI = Array.from({ length: 18 }, (_, i) => ({ left: `${(i * 37) % 100}%`, delay: `${-((i * 0.7) % 5).toFixed(1)}s`, d: `${4 + (i % 4)}s` }));

/**
 * The season header: the leading club's stadium (the game's crowd and turf painted to it) with its three best players
 * standing on it and the record on an LED board, then the champion plate and the AP award winners.
 */
export const SeasonJumbo = ({ season, live }: { season: SeasonView; live: boolean }) => {
  const sb = season.superBowl;
  const [w, l] = (sb?.score ?? '').split('-');
  const top = [...season.table].sort((a, b) => b.pct - a.pct || b.diff - a.diff)[0];
  const lead = seasonLead(season);
  const { getAllPlayers, dataVersion } = useLeague();
  const { seasonOvr } = useGamePool();
  const id = findNFLTeam(lead ?? '')?.name;
  // owner: "show the top players on that team with the QB at the front": the club's QB front and centre, its next best
  // players either side (this season's SZN while it is live, else career legacy)
  const best = useMemo(() => {
    const score = (p: Player) => (live ? seasonOvr?.ovr[`${p.position}:${p.name}`] ?? -1 : p.careerLegacy ?? 0);
    const club = getAllPlayers()
      .filter((p) => !p.isRealLegend && (!live || isInLeague(p)) && findNFLTeam(p.team)?.name === id)
      .sort((a, b) => score(b) - score(a) || (b.careerLegacy ?? 0) - (a.careerLegacy ?? 0));
    const qb = club.find((p) => p.position === 'QB');
    return qb ? [qb, ...club.filter((p) => p !== qb)] : club;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getAllPlayers, dataVersion, id, live, seasonOvr]);
  // the ticker: the club's players in order (QB first), with this season's SZN while live (owner: "a rotating ticker,
  // like the stock ticker, that rotates through the team's players")
  const tape = useMemo(() => best.slice(0, 22), [best]);
  const sznOf = (p: Player) => (live ? seasonOvr?.ovr[`${p.position}:${p.name}`] : undefined);
  // the stage: QB in the middle (celebrating), the next best alternating outwards: 4 2 [QB] 1 3
  const stage = useMemo<StagePlayer[]>(() => {
    const [qb, ...rest] = best.slice(0, 5);
    if (!qb) return [];
    const left = rest.filter((_, i) => i % 2 === 1).reverse();
    const right = rest.filter((_, i) => i % 2 === 0);
    return [...left, qb, ...right].map((p) => ({ player: p, action: p === qb ? 'celebrate' : undefined }));
  }, [best]);
  const row = season.table.find((r) => r.team === lead);
  // the last week every game of has a result: the hero's record is "after week N", never a stale "in progress" week
  // (UX audit 1.3: the bundled standings lag the live scores, so each section says what it runs through)
  const wk = playedThrough(season.weeks);
  return (
    <section aria-label={`${season.season} season`} className="sx-block">
      {lead && (
        <StadiumHeader
          club={lead}
          players={stage}
          size="m"
          arrive
          kicker={live ? `${season.season} season${wk ? ` · after week ${wk}` : ' · in progress'}` : `${season.season} season${sb ? ` · Super Bowl ${sb.roman}` : ''}`}
          title={nick(lead)}
          height={240}
          right={row ? <LedBoard label={live ? 'Best record' : 'Final record'} value={row.record} sub={`${signed(row.diff)} pts · power #${Number.isFinite(row.power) ? row.power : '–'}`} dot={3} /> : undefined}
        />
      )}
      {tape.length > 0 && (
        <div className="sx-tape" aria-label={`${nick(lead ?? '')} players`}>
          {[0, 1].map((copy) => (
            <div key={copy} className={cn('sx-tape__track', copy === 1 && 'sx-tape__track--dup')} aria-hidden={copy === 1 || undefined}>
              {tape.map((p) => {
                const szn = sznOf(p);
                return (
                  <PlayerHit key={p.name} name={p.name} pos={p.position} className="sx-tape__item">
                    <ClubStrip club={lead} size="sm">
                      <span className="sx-tape__pos">{p.position}</span> {displayName(p.name)}
                      {szn != null && <b className="sx-tape__szn">{szn}</b>}
                    </ClubStrip>
                  </PlayerHit>
                );
              })}
            </div>
          ))}
        </div>
      )}
      {lead && sb && (
        <Reveal className="sx-champ" style={cv(lead)}>
          {sb && (
            <span className="sx-confetti" aria-hidden>
              {CONFETTI.map((c, i) => (
                <i key={i} style={{ left: c.left, animationDelay: c.delay, animationDuration: c.d }} />
              ))}
            </span>
          )}
          <span className="sx-champ__logo mo-pop"><TeamLogo team={lead} decorative className="h-16 w-16" /></span>
          <div className="sx-champ__txt">
            {sb ? (
              <>
                <span className="sx-champ__kick">Super Bowl {sb.roman} champions</span>
                <span className="sx-champ__name"><PixelIcon name="trophy" size={26} /> {nick(sb.winner)}</span>
                <span className="sx-champ__over">over <TeamLogo team={sb.loser} decorative className="h-5 w-5" /> {nick(sb.loser)}</span>
              </>
            ) : top ? (
              <>
                <span className="sx-champ__kick">Best record so far</span>
                <span className="sx-champ__name">{nick(top.team)}</span>
                <span className="sx-champ__over">{top.record} · Super Bowl still to play</span>
              </>
            ) : null}
          </div>
          {sb && w && l && (
            <span className="sx-champ__led ax-ledboard" role="img" aria-label={`Final score ${w} to ${l}`}>
              <span className="ax-kicker">Final</span>
              <LedDigits value={`${w}-${l}`} dot={4} />
            </span>
          )}
        </Reveal>
      )}
    </section>
  );
};

/** A standings or ladder row opens that club's sheet (Teams); keyboard and screen-reader reachable. */
const clubLink = (team: string, year?: string | number) => ({
  role: 'link' as const,
  tabIndex: 0,
  onClick: () => openClubSeason(team, year ? Number(year) : undefined),
  onPointerEnter: prefetchClubSeason,
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openClubSeason(team, year ? Number(year) : undefined);
    }
  },
});

/* ---------------- Power board ---------------- */

/**
 * The power ranking as one LED scoreboard under a crowd strip (owner: "scoreboard i mean"): rank digits, logos, records,
 * point differential, movement against the season before and pixel-step power bars for the top ten, the rest as compact
 * plates below, and the leader's best player standing out of the board. Every row opens that club's sheet.
 */
export const PowerLadder = ({ season }: { season: SeasonView }) => {
  const rows = [...season.table].filter((r) => Number.isFinite(r.power)).sort((a, b) => a.power - b.power);
  const lead = rows[0]?.team;
  const live = !season.superBowl;
  const wk = playedThrough(season.weeks);
  const { getAllPlayers, dataVersion } = useLeague();
  const { seasonOvr } = useGamePool();
  const art = useFieldArt(lead ?? '', 'night');
  const arrival = useArrive<HTMLDivElement>(!art.pending);
  // the leader's QB (as on the season header), else his best player: this season's SZN while it is live, else career legacy
  const star = useMemo(() => {
    if (!lead) return undefined;
    const id = findNFLTeam(lead)?.name;
    const score = (p: Player) => (live ? seasonOvr?.ovr[`${p.position}:${p.name}`] ?? -1 : p.careerLegacy ?? 0);
    const club = getAllPlayers()
      .filter((p) => !p.isRealLegend && (!live || isInLeague(p)) && findNFLTeam(p.team)?.name === id)
      .sort((a, b) => score(b) - score(a) || (b.careerLegacy ?? 0) - (a.careerLegacy ?? 0));
    return club.find((p) => p.position === 'QB') ?? club[0];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getAllPlayers, dataVersion, lead, live, seasonOvr]);
  if (!rows.length) return null;
  const max = Math.max(...rows.map((r) => r.powerScore));
  const min = Math.min(...rows.map((r) => r.powerScore));
  const prev = season.prevPower;
  const top = rows.slice(0, 10);
  const rest = rows.slice(10);
  const mv = (r: (typeof rows)[number], small?: boolean) => {
    const before = prev?.[r.abbr];
    const move = before ? before - r.power : null;
    return (
      <span className={cn('pw-mv', small && 'is-s', move === null ? 'is-new' : move > 0 ? 'is-up' : move < 0 ? 'is-dn' : '')} title={before ? `Ranked ${before} the season before` : 'Not ranked the season before'}>
        {move === null ? 'NEW' : move > 0 ? <>&#9650;{move}</> : move < 0 ? <>&#9660;{-move}</> : <>&ndash;</>}
      </span>
    );
  };
  const style = { ...cv(lead), ...(art.crowd ? { ['--pw-crowd' as string]: `url(${art.crowd})` } : {}) } as CSSProperties;
  return (
    <div className="sx-block" id="season-power" style={{ scrollMarginTop: 80 }}>
      <div ref={arrival} className="pw" style={style}>
        <div className="pw-top">
          <div className="pw-crowd" aria-hidden />
          <h2 className="pw-title">
            <small>{season.season} season{live ? (wk ? ` · after week ${wk}` : ' · in progress') : ' · final'}</small>
            <b>Power rankings</b>
          </h2>
          {star && (
            <PlayerHit name={star.name} pos={star.position} className="pw-fig" label={`Open ${star.name}'s card`}>
              <StarSprite name={star.name} pos={star.position} team={lead!} size="l" celebrate />
            </PlayerHit>
          )}
        </div>
        <ol className="pw-rows">
          {top.map((r, ri) => (
            <li key={r.abbr} className={cn('pw-row sx-club-link', r.power <= 3 && 'is-top')} style={{ ...cv(r.team), ['--i' as string]: ri }} {...clubLink(r.team, season.season)} aria-label={`${r.team}, power rank ${r.power}`}>
              <span className="pw-n">{String(r.power).padStart(2, '0')}</span>
              <TeamLogo team={r.team} decorative className="pw-logo" />
              <span className="pw-name"><span>{nick(r.team)}</span></span>
              <span className="pw-rec">{r.record}</span>
              <span className="pw-diff">{signed(r.diff)}</span>
              {mv(r)}
              <span className="pw-bar" aria-hidden><i style={{ width: `${8 + (92 * (r.powerScore - min)) / Math.max(1, max - min)}%` }} /></span>
            </li>
          ))}
        </ol>
        {rest.length > 0 && (
          <ul className="pw-rest">
            {rest.map((r, ri) => (
              <li key={r.abbr} className="pw-mini sx-club-link" style={{ ...cv(r.team), ['--i' as string]: ri }} {...clubLink(r.team, season.season)} aria-label={`${r.team}, power rank ${r.power}`}>
                <span className="pw-mini__n">{r.power}</span>
                <TeamLogo team={r.team} decorative className="pw-mini__logo" />
                <span className="pw-mini__id">
                  <b>{nick(r.team)}</b>
                  <small>{r.record} · {signed(r.diff)}</small>
                </span>
                {mv(r, true)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

/** The full table behind a toggle, for anyone who wants every column. */
export const FullTable = ({ season }: { season: SeasonView }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="sx-block" id="season-table" style={{ scrollMarginTop: 80 }}>
      <div>
        <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="ax-chip">
          {open ? 'Hide the full league table' : 'Full league table'}
        </button>
      </div>
      {open && <LeagueTable season={season} />}
    </div>
  );
};
