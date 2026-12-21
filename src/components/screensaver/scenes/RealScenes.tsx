import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import type { Player } from '@/types/player';
import TeamLogo from '@/components/brand/TeamLogo';
import { careerLine } from '@/components/hof/hofUtils';
import { surnameOf } from '@/components/collection/art/shared';
import { findNFLTeam } from '@/utils/nflTeams';
import { bannerTeamOf } from '@/utils/playerExtras';
import { getReadableTextOn, liftForDarkBg } from '@/utils/teamColors';
import { reducedMotion } from '@/utils/motion';
import { PixelBall } from '@/components/ui/PixelLoader';
import { Figure, Stadium } from '../Screensaver';
import type { MilestoneData, OldNewData, TwoMinData } from './realSceneData';
import './realScenes.css';

/*
 * Three scenes made from real files only (see realSceneData.ts): Two-minute drill, Milestone watch, Old vs new.
 * The art carries each one (a drive on perspective turf, a painted progress line, two eras split by a light); text
 * stays to a lower third or an LED. Motion is CSS transforms; the few timers hold a still frame with reduced motion.
 */
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const clubVars = (club: string): CSSProperties => {
  const t = findNFLTeam(club);
  return t ? ({ '--k1': liftForDarkBg(t.primaryColor, 45), '--k2': `hsl(${t.secondaryColor})`, '--k1d': `hsl(${t.primaryColor})`, '--k-ink': getReadableTextOn(t.primaryColor) } as CSSProperties) : {};
};
const clubOfP = (p: Player) => findNFLTeam(bannerTeamOf(p))?.name ?? 'Eagles';

/** n counts up to `to` from the scene's start; reduced motion shows the final value */
const useCount = (to: number, delay = 0, ms = 2200): number => {
  const [v, setV] = useState(reducedMotion() ? to : 0);
  useEffect(() => {
    if (reducedMotion()) return;
    let raf = 0;
    const t0 = performance.now() + delay;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / ms));
      setV(Math.round(to * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, delay, ms]);
  return v;
};

/** The broadcast lower third every scene ends on: one kicker, one headline, a line, a few small numbers */
const Lower = ({ kick, head, sub, nums, club, pos = 'bl' }: { kick: string; head: string; sub?: string; nums?: { k: string; v: string }[]; club: string; pos?: 'bl' | 'tl' }) => (
  <div className={`e8-lt e8-lt--${pos}`} style={clubVars(club)}>
    <p className="sv-kick">{kick}</p>
    <h2 className="e8-lt__head">{head}</h2>
    {sub && <p className="e8-lt__sub">{sub}</p>}
    {nums && nums.length > 0 && (
      <p className="e8-lt__nums">
        {nums.map((x) => (
          <span key={x.k}>
            <b>{x.v}</b> {x.k}
          </span>
        ))}
      </p>
    )}
  </div>
);

const Flashes = ({ n, xs, y = [36, 66] }: { n: number; xs: [number, number][]; y?: [number, number] }) => (
  <span className="e8-flashes" aria-hidden="true">
    {Array.from({ length: n }, (_, i) => {
      const [a, b] = xs[i % xs.length];
      return <i key={i} style={{ '--x': a + (((i * 37) % 100) * (b - a)) / 100, '--y': y[0] + (((i * 53) % 100) * (y[1] - y[0])) / 100, '--d': `${((i * 7) % 11) * 0.37}s` } as CSSProperties} />;
    })}
  </span>
);

const Led = ({ children, className = '' }: { children: ReactNode; className?: string }) => <span className={`e8-led ${className}`}>{children}</span>;

/* ================================ Two-minute drill ================================ */
/** The clock runs 2:00 to 0:00 in the scene's first 9 s, the final lights at zero */
const useClock = (): number => {
  const [s, setS] = useState(reducedMotion() ? 0 : 120);
  useEffect(() => {
    if (reducedMotion()) return;
    const t0 = performance.now() + 800;
    const iv = window.setInterval(() => {
      const k = Math.min(1, Math.max(0, (performance.now() - t0) / 9000));
      setS(Math.round(120 * (1 - k)));
      if (k >= 1) window.clearInterval(iv);
    }, 250);
    return () => window.clearInterval(iv);
  }, []);
  return s;
};

export const TwoMinuteScene = ({ data }: { data: TwoMinData }) => {
  const clock = useClock();
  const done = clock === 0;
  const a = data.awayScore;
  const h = data.homeScore;
  const margin = Math.abs(a - h);
  const winSide: 0 | 1 = a > h ? 0 : 1;
  const names = [findNFLTeam(data.away)?.name ?? data.away, findNFLTeam(data.home)?.name ?? data.home];
  // the winner drives toward the other end zone: the away club's own end zone is on the left
  const right = winSide === 0;
  const x0 = right ? 22 : 78;
  return (
    <Stadium club={names[1]} roll={data.roll}>
      <div className="e8-tm" style={{ ...clubVars(names[winSide]), '--x0': `${x0}%`, '--dx': `${right ? 62 : -62}%`, '--fd': `${x0 + (right ? 9 : -9)}%`, '--tl': `${right ? x0 : x0 - 62}%`, '--org': right ? '0 50%' : '100% 50%' } as CSSProperties}>
        <Flashes n={18} xs={[[3, 30], [70, 97]]} y={[40, 64]} />
        <div className="e8-tm__jumbo">
          <span className="e8-tm__cable" />
          <span className="e8-tm__cable" />
          <div className="e8-tm__face">
            <span className={`e8-tm__side${done && winSide === 0 ? ' is-win' : ''}`}>
              <TeamLogo team={names[0]} size={50} decorative />
              <Led>{a}</Led>
            </span>
            <span className="e8-tm__clock">
              <i>4th</i>
              <Led className="e8-led--red">{`${Math.floor(clock / 60)}:${String(clock % 60).padStart(2, '0')}`}</Led>
            </span>
            <span className={`e8-tm__side e8-tm__side--r${done && winSide === 1 ? ' is-win' : ''}`}>
              <Led>{h}</Led>
              <TeamLogo team={names[1]} size={50} decorative />
            </span>
          </div>
        </div>
        <div className="e8-tm__field" aria-hidden="true">
          <div className="e8-tm__plane">
            {[0, 1].map((i) => (
              <span key={i} className={`e8-tm__ez e8-tm__ez--${i}`} style={clubVars(names[i])}>
                <TeamLogo team={names[i]} size={84} decorative />
              </span>
            ))}
            <span className="e8-tm__yards" />
            <span className="e8-tm__drive">
              <span className="e8-tm__trail" />
              <span className="e8-tm__fd" />
              <span className="e8-tm__los" />
              <span className="e8-tm__ball">
                <PixelBall />
              </span>
            </span>
          </div>
        </div>
        <Lower kick={`Two-minute drill · ${data.week} · ${data.season}`} head={`${names[winSide]} by ${margin}`} sub={`${names[0]} at ${names[1]}`} club={names[winSide]} pos="tl" />
      </div>
    </Stadium>
  );
};

/* ================================ Milestone watch ================================ */
export const MilestoneScene = ({ data, sprites }: { data: MilestoneData; sprites: boolean }) => {
  const p = data.player;
  const club = clubOfP(p);
  const pct = Math.min(0.985, data.have / data.mark);
  const have = useCount(data.have, 700, 3000);
  return (
    <Stadium club={club} roll={data.roll}>
      <div className="e8-ms" style={{ ...clubVars(club), '--p': pct } as CSSProperties}>
        <div className="e8-ms__board">
          <span className="e8-ms__cable" aria-hidden="true" />
          <span className="e8-ms__cable" aria-hidden="true" />
          <div className="e8-ms__face">
            <p className="sv-kick">{data.label}</p>
            <Led className="e8-ms__digits">{fmt(have)}</Led>
            <p className="e8-ms__of">of {fmt(data.mark)}</p>
          </div>
        </div>
        <div className="e8-ms__line" aria-hidden="true">
          <span className="e8-ms__track" />
          <span className="e8-ms__fill" />
          <span className="e8-ms__ticks">
            {Array.from({ length: 11 }, (_, i) => (
              <i key={i} />
            ))}
          </span>
          <span className="e8-ms__goal">
            <b>{fmt(data.mark)}</b>
          </span>
        </div>
        <div className="e8-ms__runner">
          <Figure player={p} sprites={sprites} action="run" scale={1.7} team={club} />
        </div>
        <Lower
          pos="tl"
          kick="Milestone watch"
          head={p.name}
          sub={`${fmt(data.mark - data.have)} to go · about ${data.games} ${data.games === 1 ? 'game' : 'games'} at his pace`}
          nums={[{ k: `${data.unit} a game`, v: data.perGame >= 10 ? String(Math.round(data.perGame)) : data.perGame.toFixed(1) }]}
          club={club}
        />
      </div>
    </Stadium>
  );
};

/* ================================ Old vs new ================================ */
export const OldVsNewScene = ({ data, sprites }: { data: OldNewData; sprites: boolean }) => {
  const rows = useMemo(() => {
    const a = careerLine(data.old);
    const b = careerLine(data.neu);
    return a.map((r) => ({ label: r.label, o: r.value, n: b.find((x) => x.label === r.label)?.value })).filter((r): r is { label: string; o: number; n: number } => Number.isFinite(r.o) && r.n !== undefined && Number.isFinite(r.n)).slice(0, 3);
  }, [data]);
  const oldClub = clubOfP(data.old);
  const newClub = clubOfP(data.neu);
  return (
    <Stadium club={newClub} roll={0.85}>
      <div className="e8-on">
        <div className="e8-on__then" aria-hidden="true">
          <Stadium club={oldClub} roll={0.1} look="day" />
          <span className="e8-on__grain" />
          <span className="e8-on__vig" />
        </div>
        <span className="e8-on__split" aria-hidden="true" />
        <p className="e8-on__tag e8-on__tag--l">
          Then<small>{data.oldSpan}</small>
        </p>
        <p className="e8-on__tag e8-on__tag--r">
          Now<small>{data.neuSpan}</small>
        </p>
        <div className="e8-on__who e8-on__who--l" style={clubVars(oldClub)}>
          <Figure player={data.old} sprites={sprites} scale={2.3} team={oldClub} />
          <span className="e8-on__name">{surnameOf(data.old.name)}</span>
        </div>
        <div className="e8-on__who e8-on__who--r" style={clubVars(newClub)}>
          <Figure player={data.neu} sprites={sprites} scale={2.3} team={newClub} mirror />
          <span className="e8-on__name">{surnameOf(data.neu.name)}</span>
        </div>
        <div className="e8-on__bars">
          <p className="sv-kick">{data.pos} · career</p>
          {rows.map((r, i) => {
            const tot = Math.max(1, Math.abs(r.o) + Math.abs(r.n));
            return (
              <div key={r.label} className="e8-on__row" style={{ '--i': i } as CSSProperties}>
                <b className={r.o >= r.n ? 'is-lead' : ''}>{fmt(r.o)}</b>
                <span className="e8-on__bar">
                  <i style={{ width: `${(Math.abs(r.o) / tot) * 100}%` }} />
                  <i style={{ width: `${(Math.abs(r.n) / tot) * 100}%` }} />
                  <em>{r.label}</em>
                </span>
                <b className={r.n >= r.o ? 'is-lead' : ''}>{fmt(r.n)}</b>
              </div>
            );
          })}
        </div>
      </div>
    </Stadium>
  );
};
