import { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';
import TeamLogo from '@/components/brand/TeamLogo';
import { Reveal, stag } from '@/components/motion/Reveal';
import { StarSprite } from '@/components/season/NflSeasonExtras';
import { peekKeyProps } from '@/components/peek/peekProps';
import { findNFLTeam } from '@/utils/nflTeams';
import { CAREER_STATS, ROUND_LABEL, type RosterRow, type Ticket } from '@/utils/clubSeason';
import { surname } from './ClubSeasonHero';

const nf = (n: number) => n.toLocaleString('en-US');
const ROUND_SHORT: Record<string, string> = { WC: 'WC', DIV: 'DIV', CON: 'CONF', SB: 'SB' };

export interface RosterEntry extends RosterRow {
  pos: string;
  name: string;
}

/* ---------------- The schedule: a programme fixture list ---------------- */

/**
 * Every game as a fixture row: the week, the opponent's logo, home or away, the result and a margin bar (wins in the
 * club's colour, losses red, scaled to the season's widest margin); playoff rows carry their round on gold.
 */
export const Fixtures = ({ tickets }: { tickets: Ticket[] }) => {
  const maxM = Math.max(14, ...tickets.map((t) => (t.pf != null && t.pa != null ? Math.abs(t.pf - t.pa) : 0)));
  return (
    <Reveal as="ol" className="pg-fix">
      {tickets.map((t, i) => {
        const wk = t.type === 'REG' ? String(t.week) : ROUND_SHORT[t.type] ?? t.type;
        if (t.bye) {
          return (
            <li key={`b${t.week}`} className="pg-fx is-bye mo-rise" style={stag(i, 22)}>
              <span className="pg-fx__wk num">{wk}</span>
              <span className="pg-fx__bye">Bye week</span>
            </li>
          );
        }
        const opp = findNFLTeam(t.opp);
        const m = t.pf != null && t.pa != null ? t.pf - t.pa : 0;
        const where = t.type === 'REG' ? `Week ${t.week}` : ROUND_LABEL[t.type] ?? t.type;
        const label = `${where}, ${t.home === false ? 'at' : 'vs'} ${opp?.name ?? t.opp}${t.r ? `, ${t.r === 'W' ? 'win' : t.r === 'L' ? 'loss' : 'tie'} ${t.pf} to ${t.pa}` : ''}`;
        return (
          <li key={`${t.type}${t.week}${i}`} className="mo-rise" style={stag(i, 22)}>
            <div className={cn('pg-fx', t.r && `is-${t.r}`, t.type !== 'REG' && 'is-po')} role="group" aria-label={label}>
              <span className="pg-fx__wk num">{wk}</span>
              <TeamLogo team={t.opp ?? ''} size={24} decorative className="pg-logo" />
              <span className="pg-fx__opp">
                <i>{t.home === false ? '@' : t.home ? 'vs' : ''}</i> <b>{opp?.abbreviation ?? t.opp}</b>
              </span>
              <span className="pg-fx__r num">{t.r ? `${t.r} ${t.pf}-${t.pa}` : '–'}</span>
              <span className="pg-fx__m" aria-hidden="true">{t.r && t.r !== 'T' && <i className="mo-grow" style={{ width: `${Math.max(6, (Math.abs(m) / maxM) * 100)}%` }} />}</span>
            </div>
          </li>
        );
      })}
    </Reveal>
  );
};

/* ---------------- Leaders (career totals through the season) as bust tiles ---------------- */

export const Leaders = ({ rows, club, year, onPick }: { rows: RosterEntry[]; club: string; year: number; onPick: (key: string) => void }) => {
  const cards = useMemo(
    () =>
      CAREER_STATS.map((l) => {
        const best = rows.filter((r) => (r.tot?.[l.key] ?? 0) > 0).sort((a, b) => (b.tot?.[l.key] ?? 0) - (a.tot?.[l.key] ?? 0) || a.k.localeCompare(b.k))[0];
        return best ? { l, best, v: best.tot?.[l.key] ?? 0 } : null;
      }).filter((x): x is { l: (typeof CAREER_STATS)[number]; best: RosterEntry; v: number } => !!x),
    [rows],
  );
  if (!cards.length) return <p className="pg-note">No career totals on file for this roster.</p>;
  return (
    <>
      <Reveal as="ul" className="pg-lds">
        {cards.map(({ l, best, v }, i) => (
          <li key={l.key} className="mo-pop" style={stag(i, 45)}>
            <button type="button" className="pg-ld" data-peek-ok {...peekKeyProps(best.k)} onClick={() => onPick(best.k)} aria-label={`${l.label}: ${best.name}, ${nf(v)} career. Open player card`}>
              <span className="pg-ld__sp" aria-hidden="true"><StarSprite name={best.name} pos={best.pos} team={club} size="m" kind="bust" season={year} /></span>
              <span className="pg-ld__t">
                <span className="pg-kick">{l.label}</span>
                <b className="num">{nf(v)}</b>
                <em>{best.name}<small> · {best.pos}</small></em>
              </span>
            </button>
          </li>
        ))}
      </Reveal>
      <p className="pg-note">Career totals through Y{year}</p>
    </>
  );
};

/* ---------------- The roster as a yearbook ---------------- */

const GROUPS = ['All', 'QB', 'RB', 'WR', 'TE', 'OL', 'DL', 'LB', 'DB', 'K'];
const FIRST = 16;

export const Yearbook = ({ rows, club, year, onPick }: { rows: RosterEntry[]; club: string; year: number; onPick: (key: string) => void }) => {
  const [group, setGroup] = useState('All');
  const [all, setAll] = useState(false);
  const sorted = useMemo(() => [...rows].sort((a, b) => (b.szn ?? -1) - (a.szn ?? -1) || (b.ovr ?? 0) - (a.ovr ?? 0) || a.k.localeCompare(b.k)), [rows]);
  // yearbook names: the surname, with the initial where two share it ("A. Jones", "P. Jones")
  const short = useMemo(() => {
    const n = new Map<string, number>();
    rows.forEach((r) => n.set(surname(r.name), (n.get(surname(r.name)) ?? 0) + 1));
    return (name: string) => ((n.get(surname(name)) ?? 0) > 1 ? `${name[0]}. ${surname(name)}` : surname(name));
  }, [rows]);
  const shown = sorted.filter((r) => group === 'All' || r.pos === group || (group === 'Other' && !GROUPS.includes(r.pos)));
  const list = group === 'All' && !all ? shown.slice(0, FIRST) : shown;
  const groups = useMemo(() => [...GROUPS.filter((g) => g === 'All' || rows.some((r) => r.pos === g)), ...(rows.some((r) => !GROUPS.includes(r.pos)) ? ['Other'] : [])], [rows]);
  return (
    <div className="pg-yb-wrap">
      <div className="pg-chips" role="group" aria-label="Position">
        {groups.map((g) => (
          <button key={g} type="button" className={cn('pg-chip', group === g && 'is-on')} aria-pressed={group === g} onClick={() => setGroup(g)}>{g}</button>
        ))}
      </div>
      <Reveal as="ul" className="pg-yb" key={`${group}-${all ? 1 : 0}`}>
        {list.map((r, i) => (
          <li key={r.k} className="mo-pop" style={stag(i, 22)}>
            <button type="button" className="pg-ybt" data-peek-ok {...peekKeyProps(r.k)} onClick={() => onPick(r.k)} aria-label={`${r.pos} ${r.name}${r.szn != null ? `, season rating ${r.szn}` : ''}. Open player card`}>
              <span className="pg-ybt__sp" aria-hidden="true"><StarSprite name={r.name} pos={r.pos} team={club} size="m" kind="bust" season={year} /></span>
              {r.szn != null && <span className={cn('pg-szn num', r.szn >= 90 ? 'is-hi' : r.szn >= 80 && 'is-mid')}>{r.szn}</span>}
              <b className="pg-ybt__n" title={r.name}>{short(r.name)}</b>
              <span className="pg-ybt__m num">{r.pos}{r.ovr != null ? ` · ${r.ovr} OVR` : ''}</span>
            </button>
          </li>
        ))}
      </Reveal>
      {group === 'All' && shown.length > FIRST && (
        <button type="button" className="pg-more" onClick={() => setAll((v) => !v)}>{all ? 'Show the top 16' : `Show all ${shown.length}`}</button>
      )}
      <p className="pg-note">By SZN · tap a player for his card</p>
    </div>
  );
};
