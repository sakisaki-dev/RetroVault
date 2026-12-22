import { Trophy } from 'lucide-react';
import { useMemo, type CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import { InfoTip } from '@/components/ui/InfoTip';
import TeamLogo from '@/components/timeline/TeamLogo';
import { clubVars } from '@/components/arcade';
import { Reveal, stag, useArrive } from '@/components/motion/Reveal';
import { findNFLTeam } from '@/utils/nflTeams';
import { openTeamPage } from '@/utils/teamSearch';
import { picture, pickRows, playedPlayoffs, seedText, SPOTS, type Entry } from '@/utils/playoffPicture';
import { playedThrough, type SeasonView } from '@/utils/seasonLive';
import { SectionTitle } from './SeasonGames';
import { ClinchTag } from './ClinchTag';
import './sx.css';
import './playoffs.css';

/**
 * Season page, Playoffs: both conferences' seeds 1 to 7 (the bye in gold), a dashed cut line and the first club out,
 * for any season with weekly scores (the final seeds once the regular season is over, "as it stands" with clinch and
 * elimination marks before). Rules over the standings only: see src/utils/playoffPicture.ts. Where the game's
 * tiebreaker would decide, the seed shows as a range and the row is dashed: nothing here breaks a tie.
 */
const cv = (club?: string | null) => clubVars(club) as CSSProperties;
const rec = (e: Entry) => `${e.w}-${e.l}${e.t ? `-${e.t}` : ''}`;

const Conf = ({ conf, rows }: { conf: string; rows: Entry[] }) => {
  const lastLive = rows.reduce((n, e, i) => (e.status === 'out' ? n : i + 1), 0);
  const shown = rows.slice(0, Math.min(10, Math.max(SPOTS, lastLive) + 1));
  return (
    <section className="ps-col" aria-label={`${conf} seeds`}>
      <h4 className="po-h">{conf}</h4>
      <ol className="ps-list">
        {shown.map((e, i) => {
          const nick = findNFLTeam(e.team)?.name ?? e.team;
          const out = i >= SPOTS;
          const bye = e.lo === 1 && e.hi === 1;
          const what = e.status === 'out' ? 'Out' : e.status === 'line' ? `On the line, seed ${e.lo} at best` : `Seed ${seedText(e)}`;
          return (
            <li key={e.abbr} className={cn(out && 'is-out')}>
              {i === SPOTS && <span className="ps-cut" aria-hidden />}
              <button
                type="button"
                className={cn('ps-row mo-rise', bye && 'is-bye', e.status === 'line' && 'is-line')}
                style={{ ...cv(nick), ...stag(i, 40) }}
                onClick={() => openTeamPage(nick)}
                aria-label={`${what}: ${nick}, ${rec(e)}${bye ? ', first-round bye' : ''}. Open the team`}
              >
                <span className="ps-n">{seedText(e)}</span>
                <TeamLogo team={nick} decorative className="ps-logo" />
                <b className="ps-abbr">{e.abbr}</b>
                <ClinchTag tag={e.mark} />
                <span className="ps-rec">{rec(e)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

const PlayoffSeeds = ({ season }: { season: SeasonView }) => {
  const arrive = useArrive<HTMLDivElement>();
  const pic = useMemo(() => picture(pickRows(season), playedPlayoffs(season)), [season]);
  const through = playedThrough(season.weeks);
  const anyMark = pic.marks.size > 0;
  return (
    <div ref={arrive} className="sx-block po" id="season-playoffs">
      <SectionTitle kicker={pic.final ? `${season.season} final seeds` : `${season.season} · as it stands after week ${through}`} glyph={Trophy}>
        Playoffs
      </SectionTitle>
      <Reveal className="ps">
        <div className="ps-grid">
          <Conf conf="AFC" rows={pic.conf.AFC} />
          <Conf conf="NFC" rows={pic.conf.NFC} />
        </div>
        <div className="ps-foot">
          <p className="sx-note">
            Seed 1 gets the bye
            {anyMark ? (
              <>
                {' · '}
                <b>x</b> in · <b>y</b> division · <b>z</b> top seed · <b>e</b> out
              </>
            ) : pic.hasTies ? (
              ' · dashed or ranged: not settled'
            ) : null}
          </p>
          <InfoTip label="How the seeds are worked out">
            <p>
              Seven clubs a conference: the four division winners are seeds 1 to 4, then three wild cards. Only the 1 seed has a bye. Rounds: Wild Card,
              Divisional, Conference, Super Bowl.
            </p>
            <p className="mt-2">
              Read from the save and the game&apos;s code: the coach rating pays by seed 1 to 4, the finish labels name the rounds, and the coached club
              was the top seed and opened in the Divisional round every season with scores (it met a 7 seed twice, never an 8th).
            </p>
            <p className="mt-2">
              The game&apos;s tiebreakers aren&apos;t documented, so none is applied. A seed shows as a number only when it holds whatever the tiebreak;
              level records show a range, and a club whose place in the field would turn on one is dashed (7+). Past seasons use the game&apos;s own
              division order; a club that played a playoff game is in.
            </p>
            {!pic.final && (
              <p className="mt-2">
                x, y, z and e are proved from wins and games left alone, so they hold whatever the tiebreak and however a tie counts.
              </p>
            )}
          </InfoTip>
        </div>
      </Reveal>
    </div>
  );
};

export default PlayoffSeeds;
