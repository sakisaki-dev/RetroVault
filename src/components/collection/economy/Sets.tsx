import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';
import TeamLogo from '@/components/brand/TeamLogo';
import { findNFLTeam } from '@/utils/nflTeams';
import { PACKS, finishRank, type CollectionState } from '@/utils/collection';
import { fmtCoins } from '@/utils/cardMarket';
import { SET_LEVELS, claimSet, isSetLevelClaimed, setProgress, setReward, type CollectionSet, type SetKind, type SetLevel } from '@/utils/economy';
import type { CardInfo } from '../useCardPool';

interface SetsProps {
  sets: CollectionSet[];
  state: CollectionState;
  byKey: Map<string, CardInfo>;
  /** Base card value now per card key (for the bonus) */
  values: Record<string, number>;
  onOpenCard: (info: CardInfo) => void;
}

const KINDS: { key: SetKind | 'all'; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'hof', label: 'Hall of Fame' },
  { key: 'champion', label: 'Champions' },
  { key: 'club', label: 'Club rosters' },
];
const PAGE = 9;

/** Set levels: the same sets again at Silver or better, then Gold or better. */
export const SetsInfo = () => (
  <details className="ec-info">
    <summary>How sets work</summary>
    <p>
      Own every player in a set (any art, any finish) to claim coins and a pack; the pack steps up with the set&apos;s total card value. Level 2 asks for every member at Silver or better and pays 2× the
      coins, Level 3 Gold or better and 5×, each with the same pack. Champion seasons with the same roster are one set.
    </p>
  </details>
);

/**
 * Set bonuses: every club's active roster, every Super Bowl champion of the coach's and every Hall of Fame class.
 * Ready-to-claim sets first, then the closest to done. Owning every member's card (any art or finish) unlocks the
 * one-time bonus (coins plus a pack); the cards stay in the binder.
 */
const Sets = ({ sets, state, byKey, values, onOpenCard }: SetsProps) => {
  const [kind, setKind] = useState<SetKind | 'all'>('all');
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [level, setLevel] = useState<SetLevel>(1);
  const claimedIds = state.setsClaimed;
  // The bonus is priced from the market: no claim until it has loaded
  const pricesReady = Object.keys(values).length > 0;
  const rows = useMemo(
    () =>
      sets
        .filter((s) => kind === 'all' || s.kind === kind)
        .map((s) => ({ s, p: setProgress(s, state.cards, level), r: setReward(s, values, level), claimed: isSetLevelClaimed(claimedIds, s, level) }))
        .sort((a, b) => {
          const ra = a.p.done && !a.claimed ? 0 : a.claimed ? 2 : 1;
          const rb = b.p.done && !b.claimed ? 0 : b.claimed ? 2 : 1;
          return ra - rb || b.p.have / b.p.total - a.p.have / a.p.total || a.p.total - b.p.total;
        }),
    [sets, kind, state.cards, values, claimedIds, level],
  );
  const minRank = finishRank(SET_LEVELS[level - 1].min);
  const meets = (k: string) => !!state.cards[k] && finishRank(state.cards[k].best) >= minRank;
  const ready = rows.filter((x) => x.p.done && !x.claimed).length;
  const doneCount = sets.filter((s) => isSetLevelClaimed(claimedIds, s, level)).length;

  const claim = (s: CollectionSet, r: ReturnType<typeof setReward>) => {
    if (claimSet(s, r, level)) toast.success(`Set bonus${level > 1 ? ` L${level}` : ''}: ${s.title}`, { description: `+${fmtCoins(r.coins)} coins and a ${PACKS[r.pack].label}.` });
    else toast('That set is not complete yet.');
  };

  return (
    <div>
      <div className="ec-filters mb-2" role="group" aria-label="Set level">
        {SET_LEVELS.map((l) => (
          <button
            key={l.level}
            type="button"
            className={cn('cd-chip', level === l.level && 'is-on')}
            style={{ ['--cd-tier' as string]: 'hsl(var(--gold))' }}
            aria-pressed={level === l.level}
            onClick={() => {
              setLevel(l.level);
              setLimit(PAGE);
              setOpen(null);
            }}
          >
            Level {l.level}
            <span className="text-muted-foreground">{l.label}</span>
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="ec-filters" role="group" aria-label="Set type">
          {KINDS.map((k) => (
            <button
              key={k.key}
              type="button"
              className={cn('cd-chip', kind === k.key && 'is-on')}
              style={{ ['--cd-tier' as string]: 'hsl(var(--gold))' }}
              aria-pressed={kind === k.key}
              onClick={() => {
                setKind(k.key);
                setLimit(PAGE);
              }}
            >
              {k.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          {doneCount} of {sets.length} claimed{ready ? ` · ${ready} ready` : ''}
        </p>
      </div>
      <SetsInfo />
      <ul className="ec-sets" aria-label="Sets">
        {rows.slice(0, limit).map(({ s, p, r, claimed: was }) => {
          const team = s.team ? findNFLTeam(s.team) : null;
          const isOpen = open === s.id;
          return (
            <li
              key={s.id}
              className={cn('ec-set', p.done && !was && 'is-ready', was && 'is-claimed')}
              style={team ? ({ ['--t1' as string]: team.primaryColor, ['--t2' as string]: team.secondaryColor } as React.CSSProperties) : undefined}
            >
              {team && (
                <span className="ec-set__logo" aria-hidden="true">
                  <TeamLogo team={team} size={96} decorative />
                </span>
              )}
              <p className="ec-kicker flex items-center gap-1.5">
                {s.kind === 'hof' && <Trophy className="h-3 w-3 text-gold" aria-hidden="true" />}
                {s.sub}
                {s.alsoIds?.length ? <span className="ec-merged">{s.alsoIds.length + 1} seasons</span> : null}
              </p>
              <h3 className="ec-set__title mt-1">{s.title}</h3>
              <div className="mt-2 flex items-center gap-2">
                <span className="ec-bar flex-1" role="progressbar" aria-label={`${s.title}: ${p.have} of ${p.total} cards at level ${level}`} aria-valuemin={0} aria-valuemax={p.total} aria-valuenow={p.have}>
                  <i className="mo-grow" style={{ width: `${(p.have / Math.max(1, p.total)) * 100}%` }} />
                </span>
                <span className="font-mono text-xs tabular-nums">
                  {p.have}/{p.total}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="ec-reward">
                  <span className="ec-coin ec-coin--sm" aria-hidden="true" />+{pricesReady ? fmtCoins(r.coins) : '…'}
                </span>
                <span className="ec-reward">+ {PACKS[r.pack].label.replace(/ Pack$/, '')} pack</span>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                {was ? (
                  <span className="ec-stamp">Claimed</span>
                ) : p.done ? (
                  <button type="button" className="ec-btn ec-btn--gold ec-btn--sm" onClick={() => claim(s, r)} disabled={!pricesReady}>
                    {pricesReady ? 'Claim bonus' : 'Loading prices…'}
                  </button>
                ) : null}
                <button type="button" className="ec-btn ec-btn--ghost ec-btn--sm" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)}>
                  {isOpen ? 'Hide players' : p.done ? 'Players' : `${p.total - p.have} ${level > 1 ? 'to upgrade' : 'missing'}`}
                </button>
              </div>
              {isOpen && (
                <ul className="ec-members" aria-label={`${s.title} players`}>
                  {[...s.members]
                    .sort((a, b) => Number(meets(a)) - Number(meets(b)))
                    .map((k) => {
                      const info = byKey.get(k);
                      const have = !!state.cards[k];
                      const ok = meets(k);
                      return (
                        <li key={k}>
                          {have && info ? (
                            <button type="button" className={cn('ec-member', ok ? 'is-owned' : 'is-short')} onClick={() => onOpenCard(info)} title={ok ? undefined : `Needs ${SET_LEVELS[level - 1].label}`}>
                              <i aria-hidden="true" />
                              {info.player.name}
                            </button>
                          ) : (
                            <span className="ec-member" title="Not in your binder yet">
                              <i aria-hidden="true" />
                              {info?.player.name ?? k.slice(k.indexOf(':') + 1)}
                              <span className="sr-only"> (missing)</span>
                            </span>
                          )}
                        </li>
                      );
                    })}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {rows.length > limit && (
        <div className="mt-3 flex justify-center">
          <button type="button" className="ec-btn ec-btn--ghost ec-btn--sm" onClick={() => setLimit((l) => l + PAGE * 2)}>
            Show more sets ({rows.length - limit})
          </button>
        </div>
      )}
    </div>
  );
};

export default Sets;
