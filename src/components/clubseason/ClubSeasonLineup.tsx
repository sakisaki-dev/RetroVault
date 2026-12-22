import { useMemo, type CSSProperties } from 'react';
import { InfoTip } from '@/components/ui/InfoTip';
import { cn } from '@/lib/utils';
import TeamLogo from '@/components/brand/TeamLogo';
import { Reveal, stag } from '@/components/motion/Reveal';
import ClubStrip from '@/components/brand/ClubStrip';
import { peekKeyProps } from '@/components/peek/peekProps';
import { StarSprite } from '@/components/season/NflSeasonExtras';
import type { RosterEntry } from './ClubSeasonParts';
import { surname } from './ClubSeasonHero';

const nf = (n: number) => n.toLocaleString('en-US');

interface Slot {
  pos: string;
  /** How many of this position start */
  n: number;
  /** The one figure on his card */
  figure: (r: RosterEntry) => [value: string, label: string] | null;
}
const ovr = (r: RosterEntry): [string, string] | null => (r.ovr != null ? [nf(r.ovr), 'OVR'] : null);
/* Retro Bowl rosters are 10 players (save_state settings.roster_cap = 10): six on offense, four on defense. */
const OFFENSE: Slot[] = [
  { pos: 'QB', n: 1, figure: ovr },
  { pos: 'RB', n: 1, figure: ovr },
  { pos: 'WR', n: 2, figure: ovr },
  { pos: 'TE', n: 1, figure: ovr },
  { pos: 'OL', n: 1, figure: ovr },
];
const DEFENSE: Slot[] = [
  { pos: 'DL', n: 1, figure: ovr },
  { pos: 'LB', n: 1, figure: ovr },
  { pos: 'DB', n: 2, figure: ovr },
];

interface Starter {
  r: RosterEntry;
  figure: [string, string] | null;
}
/** Each spot goes to the club's best-rated player there that season (SZN, then card OVR) */
const pickUnit = (rows: RosterEntry[], slots: Slot[]): Starter[] =>
  slots.flatMap((s) =>
    rows
      .filter((r) => r.pos === s.pos)
      .sort((a, b) => (b.szn ?? -1) - (a.szn ?? -1) || (b.ovr ?? 0) - (a.ovr ?? 0) || a.k.localeCompare(b.k))
      .slice(0, s.n)
      .map((r) => ({ r, figure: s.figure(r) })),
  );

const Card = ({ s, club, year, i, lead, onPick }: { s: Starter; club: string; year: number; i: number; lead?: boolean; onPick: (k: string) => void }) => {
  const { r, figure } = s;
  return (
    <li className={cn('pg-lu mo-rise', lead && 'is-lead')} style={{ ...stag(i, 60) }}>
      <button type="button" className="pg-lu__b" data-peek-ok {...peekKeyProps(r.k)} onClick={() => onPick(r.k)} aria-label={`${r.pos} ${r.name}${figure ? `, ${figure[0]} ${figure[1]}` : ''}. Open player card`}>
        <span className="pg-lu__art" aria-hidden="true">
          <span className="pg-lu__sp"><StarSprite name={r.name} pos={r.pos} team={club} size="l" kind="figure" season={year} /></span>
          {r.szn != null && <span className={cn('pg-szn num', r.szn >= 90 && 'is-hi')}>{r.szn}</span>}
        </span>
        <span className="pg-lu__strip">
          <i>{r.pos}</i>
          <ClubStrip team={club} label={surname(r.name)} size="sm" />
        </span>
        <span className="pg-lu__fig">{figure ? <><b className="num">{figure[0]}</b>{figure[1]}</> : <span className="pg-dim">{r.pos}</span>}</span>
      </button>
    </li>
  );
};

const OFF_POS = new Set(OFFENSE.map((s) => s.pos));
const CAP = 10;
const bySzn = (a: RosterEntry, b: RosterEntry) => (b.szn ?? -1) - (a.szn ?? -1) || (b.ovr ?? 0) - (a.ovr ?? 0) || a.k.localeCompare(b.k);

/** Slots first, then any roster spot still open (a club with three DBs and no DL) goes to the best player left, up to ten */
const pickRoster = (rows: RosterEntry[]): { off: Starter[]; def: Starter[] } => {
  const off = pickUnit(rows, OFFENSE);
  const def = pickUnit(rows, DEFENSE);
  const used = new Set([...off, ...def].map((s) => s.r.k));
  const extra = rows.filter((r) => !used.has(r.k) && (OFF_POS.has(r.pos) || DEFENSE.some((d) => d.pos === r.pos))).sort(bySzn).slice(0, Math.max(0, CAP - used.size));
  for (const r of extra) (OFF_POS.has(r.pos) ? off : def).push({ r, figure: ovr(r) });
  return { off, def };
};

const ClubSeasonLineup = ({ rows, club, clubName, year, onPick }: { rows: RosterEntry[]; club: string; clubName: string; year: number; onPick: (key: string) => void }) => {
  const { off, def } = useMemo(() => pickRoster(rows), [rows]);
  if (off.length + def.length < 3) return null;
  return (
    <Reveal as="section" className="pg-spread" aria-label={`${year} ${clubName} roster`}>
      <span className="pg-spread__wm" aria-hidden="true"><TeamLogo team={club} size={320} decorative /></span>
      <header className="pg-spread__h mo-rise">
        <span className="pg-kick">Centre spread · Y{year}</span>
        <h2>Top of the roster</h2>
        <p>The Y{year} {clubName}, offense and defense.</p>
      </header>
      {off.length > 0 && (
        <div className="pg-unit">
          <h3 className="pg-unit__h"><span>Offense</span></h3>
          <ol className="pg-lus is-off" style={{ ['--n' as string]: off.length } as CSSProperties}>
            {off.map((s, i) => <Card key={s.r.k} s={s} club={club} year={year} i={i} lead={i === 0 && s.r.pos === 'QB'} onPick={onPick} />)}
          </ol>
        </div>
      )}
      {def.length > 0 && (
        <div className="pg-unit">
          <h3 className="pg-unit__h"><span>Defense</span></h3>
          <ol className="pg-lus is-def" style={{ ['--n' as string]: def.length } as CSSProperties}>
            {def.map((s, i) => <Card key={s.r.k} s={s} club={club} year={year} i={off.length + i} onPick={onPick} />)}
          </ol>
        </div>
      )}
      <p className="pg-spread__note">Best-rated player at each spot<InfoTip className="ml-1 align-middle">Each spot goes to the club&rsquo;s player with the best season rating (SZN) there that year, then the highest card OVR. Players are placed by their stints; a season split between two clubs counts on neither.</InfoTip></p>
    </Reveal>
  );
};

export default ClubSeasonLineup;
