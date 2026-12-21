import { useEffect, useMemo } from 'react';
import { Hourglass, Sprout } from 'lucide-react';
import CountUp from '@/components/brand/CountUp';
import PageTabs from '@/components/nav/PageTabs';
import type { Player } from '@/types/player';
import { useHubRoute } from '../stats/hub/hashRoute';
import { useSaveState } from './saveData';
import { buildClock, farewellTour, prospectBoard } from './clockModel';
import FarewellTour from './FarewellTour';
import ProspectBoard, { type DraftInfo } from './ProspectBoard';
import { useLeagueContent, type LeagueContent } from '@/utils/leagueContent';
import type { SaveState } from './saveData';
import './clock.css';
import PixelLoader from '@/components/ui/PixelLoader';

/**
 * The Clock (Stats › Clock, #stats/clock/<view>): the league's ages from the owner's live save. Two views: the
 * Farewell Tour (last and next-to-last seasons) and the Prospect board (under-25s by room to grow). The league-wide
 * age curves live on Stats › Graphs (#stats/graphs/age-curves; old #stats/clock/curves links go there).
 * All computed (clockModel.ts); the view lives in the hash's section so each is linkable.
 */

const VIEWS = [
  { id: 'farewell', label: 'Farewell Tour', short: 'Farewell', Icon: Hourglass },
  { id: 'prospects', label: 'Prospects', short: 'Prospects', Icon: Sprout },
] as const;
type View = (typeof VIEWS)[number]['id'];

const rec = (w: number, l: number, t: number) => `${w}-${l}${t ? `-${t}` : ''}`;
const pctOf = (w: number, l: number, t: number) => (w + l + t ? w / (w + l + t) : 0);

/**
 * What the next draft is built from (docs/SAVE_INVENTORY.md 7.4): the coach's last completed season (coach.json),
 * or, when he has moved clubs since (currentStint after that season), 0.05 × the new club's offense + defense from
 * the save. Plus this season so far from the save's standings.
 */
const draftInfo = (content: LeagueContent | null, state: SaveState): DraftInfo | null => {
  const coach = content?.coach;
  const last = coach?.seasons.at(-1);
  if (!last) return null;
  const club = state.clubs[state.club];
  const now = club ? { record: rec(club.w, club.l, club.t), pct: pctOf(club.w, club.l, club.t), season: `Y${state.season}` } : undefined;
  const stint = coach?.currentStint;
  if (stint && stint.from > last.year) {
    const nc = state.clubs[stint.team];
    if (!nc) return null;
    return { record: `${nc.off}+${nc.def} O+D`, season: `Y${stint.from}`, pct: Math.min(1, 0.05 * (nc.off + nc.def)), clubChange: `After the move to the ${stint.team}`, now };
  }
  return { record: rec(last.w, last.l, last.t), season: `Y${last.year}`, pct: pctOf(last.w, last.l, last.t), now: last.year < state.season ? now : undefined };
};

const ClockPage = ({ players, onSelect }: { players: Player[]; onSelect: (p: Player) => void }) => {
  const state = useSaveState();
  const { route, navigate } = useHubRoute();
  const view: View = (VIEWS.find((v) => v.id === route.section)?.id ?? 'farewell') as View;
  const all = useMemo(() => (state ? buildClock(state, players) : []), [state, players]);
  const { content } = useLeagueContent();
  const draft = useMemo(() => (state ? draftInfo(content, state) : null), [content, state]);

  // The age curves moved to Stats › Graphs
  useEffect(() => {
    if (route.section === 'curves') navigate({ tab: 'career', sub: 'graphs', section: 'age-curves' }, { replace: true });
  }, [route.section, navigate]);

  const go = (v: View) => navigate({ tab: 'career', sub: 'clock', section: v === 'farewell' ? undefined : v }, { replace: true });
  if (state === undefined) {
    return (
      <PixelLoader label="Clock" what="the clock" minHeight="50vh" className="container justify-start pt-16" />
    );
  }
  if (!state) {
    return (
      <div className="container py-12">
        <p className="clk-empty">No save has been imported yet: the clock starts once the game&apos;s save is read.</p>
      </div>
    );
  }

  const tour = farewellTour(all);
  const finals = tour.filter((c) => c.left === 0).length;
  const ones = tour.filter((c) => c.left === 1).length;
  const prospects = prospectBoard(all).length;

  return (
    <div className="clk rv-load-in container py-3 sm:py-4">
      <header className="clk-band">
        <div className="clk-band__id">
          <h1 className="clk-band__title">
            The <span className="text-gold">Clock</span>
          </h1>
          <p className="clk-band__intro">Who walks off and who still grows · Y{state.season} week {state.week} save</p>
        </div>
      </header>

      <PageTabs<View> label="Clock views" value={view} onChange={go} className="clk-pagetabs" tabs={VIEWS.map((v) => ({ value: v.id, label: v.label, short: v.short, Icon: v.Icon }))} />
      <dl className="clk-score" aria-label="The league's clock in numbers">
        {[
          ['FINAL', finals],
          ['ONE MORE', ones],
          ['UNDER 25', prospects],
        ].map(([k, n]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              <CountUp value={n as number} now />
            </dd>
          </div>
        ))}
      </dl>


      <div key={view} className="rv-view-in mt-3">
        {view === 'farewell' && <FarewellTour all={all} season={state.season} week={state.week} onSelect={onSelect} />}
        {view === 'prospects' && <ProspectBoard all={all} onSelect={onSelect} draft={draft} />}
      </div>
    </div>
  );
};

export default ClockPage;
