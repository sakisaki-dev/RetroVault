import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import { Choice } from '@/components/controls';
import CountUp from '@/components/brand/CountUp';
import { stag, useReveal } from '@/components/motion/Reveal';
import ClubStrip from '@/components/brand/ClubStrip';
import TeamLogo from '@/components/brand/TeamLogo';
import { formatNumber } from '@/utils/metricColors';
import type { Player, Position } from '@/types/player';
import { careerLine, farewellTour, liveGames, type ClockPlayer } from './clockModel';
import { ClockPips, ClockStage, LampBar, Medals, PosterRail, clubVars } from './clockParts';
import { peekProps } from '@/components/peek/peekProps';

interface Props {
  all: ClockPlayer[];
  season: number;
  week: number;
  onSelect: (p: Player) => void;
}

const POS_ORDER: Position[] = ['QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB'];
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const fmt = (v: number) => formatNumber(Math.round(v));
const SHORT: Record<string, string> = { Games: 'GP', 'Pass yds': 'PASS YDS', 'Pass TD': 'PASS TD', 'Rush yds': 'RUSH YDS', 'Rush TD': 'RUSH TD', 'Rec yds': 'REC YDS', 'Rec TD': 'REC TD', Blocks: 'BLK', Tackles: 'TKL', Sacks: 'SCK', INT: 'INT', Legacy: 'LEGACY' };

/** Games, his position's two defining totals (live: league career + this season so far) and Career Legacy */
const statsOf = (c: ClockPlayer) => {
  const line = careerLine(c.player!, c.season);
  return [{ label: 'Games', value: liveGames(c) }, ...line, { label: 'Legacy', value: c.legacy }].map((x) => ({
    label: SHORT[x.label] ?? x.label.toUpperCase(),
    value: Math.round(x.value),
    gold: x.label === 'Legacy',
  }));
};
const lampsOf = (c: ClockPlayer) =>
  statsOf(c).map((x) => ({ label: x.label, value: fmt(x.value), count: x.gold ? x.value : undefined, tone: x.gold ? ('gold' as const) : ('chalk' as const) }));

/** The last lap: the three best careers on their way out, as swipeable posters in their club's colours */
const LastLap = ({ list, season, onSelect }: { list: ClockPlayer[]; season: number; onSelect: (p: Player) => void }) => (
  <section aria-labelledby="clk-lastlap">
    <h3 id="clk-lastlap" className="clk-sb">
      <span className="clk-sb__t">The last lap</span>
      <span className="clk-sb__note">the best careers on their way out</span>
    </h3>
    <PosterRail
      items={list.map((c, i) => ({
        c,
        no: i + 1,
        tag: `ENDS Y${season + c.left}`,
        hot: c.left === 0,
        stats: statsOf(c),
        label: `No. ${i + 1}, ${c.name}, ${c.pos}, ${c.team}, age ${c.age}, ${c.left === 0 ? 'final season' : 'one more season'}. Open his card`,
      }))}
      onSelect={onSelect}
    />
  </section>
);

/** One player as a club-colour broadcast strip */
/** Share of his two-season farewell window still to play (this season's weeks are 18) */
const windowLeft = (c: ClockPlayer, week: number) => Math.max(0.03, Math.min(1, (c.left + 1 - Math.min(1, Math.max(0, week - 1) / 18)) / 2));

const Row = ({ c, rank, i, season, week, onSelect }: { c: ClockPlayer; rank: number; i: number; season: number; week: number; onSelect: (p: Player) => void }) => {
  const reveal = useReveal<HTMLLIElement>();
  return (
  <li ref={reveal} className="mo-auto" style={stag(i % 6)}>
    <button type="button" className="clk-bs" style={clubVars(c.team)} {...peekProps(c.player)} onClick={() => onSelect(c.player!)} aria-label={`${rank}. ${c.name}, ${c.pos}, ${c.team}, age ${c.age}. Open his card`}>
      <span className="clk-bs__mark" aria-hidden="true">
        <TeamLogo team={c.team} size={72} decorative />
      </span>
      <span className="clk-bs__rank">{rank}</span>
      <ClockStage c={c} size="row" action="run" />
      <span className="clk-bs__who">
        <ClubStrip team={c.team} label={c.name} size="md" />
        <span className="clk-bs__sub">
          {c.pos} · AGE {c.age}
        </span>
      </span>
      <ClockPips c={c} season={season} className="clk-bs__clock" />
      <LampBar cells={lampsOf(c)} className="clk-bs__lamps" />
      <Medals p={c.player!} className="clk-bs__medals" />
      <span className="clk-drain" aria-hidden="true">
        <i style={{ transform: `scaleX(${windowLeft(c, week).toFixed(3)})` }} />
      </span>
    </button>
  </li>
  );
};

const GroupRows = ({ id, title, note, rows, season, week, swap, onSelect }: { id: string; title: string; note: string; rows: { c: ClockPlayer; rank: number }[]; season: number; week: number; swap: string; onSelect: (p: Player) => void }) => {
  if (!rows.length) return null;
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="clk-sb clk-sb--sticky">
        <span className="clk-sb__t">{title}</span>
        <span className="clk-sb__n">
          <CountUp value={rows.length} now />
        </span>
        <span className="clk-sb__note">{note}</span>
      </h3>
      <ol key={swap} data-no-mo className="clk-strips">
        {rows.map(({ c, rank }, i) => (
          <Row key={c.key} c={c} rank={rank} i={i} season={season} week={week} onSelect={onSelect} />
        ))}
      </ol>
    </section>
  );
};

const FarewellTour = ({ all, season, week, onSelect }: Props) => {
  const tour = useMemo(() => farewellTour(all), [all]);
  const [pos, setPos] = useState<Position | 'ALL'>('ALL');
  if (!tour.length) return <p className="clk-empty">Nobody in the league is within two seasons of retirement.</p>;
  const final = tour.filter((c) => c.left === 0);
  const one = tour.filter((c) => c.left === 1);
  const top = tour.slice(0, 3);
  const topKeys = new Set(top.map((c) => c.key));
  const rings = final.reduce((n, c) => n + (c.player?.rings ?? 0), 0);
  const positions = POS_ORDER.filter((p) => tour.some((c) => c.pos === p));
  // ranks stay the player's place in his whole group, also when a position filter is on
  const ranked = (group: ClockPlayer[]) => {
    const start = top.filter((c) => group.includes(c)).length + 1;
    return group
      .filter((c) => !topKeys.has(c.key))
      .map((c, i) => ({ c, rank: start + i }))
      .filter((x) => pos === 'ALL' || x.c.pos === pos);
  };
  return (
    <div className="clk-stack">
      <p className="clk-takeaway">
        {plural(final.length, 'player')} in {final.length === 1 ? 'his' : 'their'} final season ({plural(rings, 'ring')} between them), {one.length} more with one season left. Totals include Y{season} through
        week {week}.
      </p>
      <LastLap list={top} season={season} onSelect={onSelect} />
      <Choice<string> label="Filter by position" prefix="POS" value={pos} onChange={(v) => setPos(v as typeof pos)} options={(['ALL', ...positions] as const).map((p) => ({ value: p as string, label: p === 'ALL' ? 'All' : p, text: p === 'ALL' ? 'All' : p }))} />
      <GroupRows id="clk-final" title="Final season" note={`ends Y${season}`} rows={ranked(final)} season={season} week={week} swap={pos} onSelect={onSelect} />
      <GroupRows id="clk-one" title="One more season" note={`ends Y${season + 1}`} rows={ranked(one)} season={season} week={week} swap={pos} onSelect={onSelect} />
    </div>
  );
};

export default FarewellTour;
