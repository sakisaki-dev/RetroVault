import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import TeamLogo from '@/components/brand/TeamLogo';
import { getNFLTeamById } from '@/utils/nflTeams';
import { PACKS, TIERS, VARIANTS, tierLabel, type CollectionState, type CountedPack, type Tier, type Variant } from '@/utils/collection';
import { fmtCoins } from '@/utils/cardMarket';
import {
  ALBUM_ARTS,
  ALBUM_STEPS,
  KIT_WALL_ID,
  KIT_WALL_REWARD,
  MASTER_REWARDS,
  albumClaimId,
  albumProgress,
  albumReward,
  claimGoal,
  masterClaimId,
  masterProgress,
  type GoalReward,
} from '@/utils/economy';
import type { Goals } from './goals';

type View = 'albums' | 'masters' | 'wall';
const VIEWS: { key: View; label: string }[] = [
  { key: 'albums', label: 'Art albums' },
  { key: 'masters', label: 'Tier masters' },
  { key: 'wall', label: 'Kit wall' },
];

/** "Premium" / "2× Holo Showcase": a reward's packs on one line. */
const packLine = (packs: CountedPack[]) => {
  const n = new Map<CountedPack, number>();
  packs.forEach((p) => n.set(p, (n.get(p) ?? 0) + 1));
  return [...n.entries()].map(([p, c]) => `${c > 1 ? `${c}× ` : ''}${PACKS[p].label.replace(/ Pack$/, '')}`).join(' + ');
};

const RewardChips = ({ r }: { r: GoalReward }) => (
  <span className="inline-flex flex-wrap items-center gap-1.5">
    <span className="ec-reward">
      <span className="ec-coin ec-coin--sm" aria-hidden="true" />+{fmtCoins(r.coins)}
    </span>
    <span className="ec-reward">+ {packLine(r.packs)}</span>
  </span>
);

const AlbumsInfo = () => (
  <details className="ec-info">
    <summary>How goals work</summary>
    <p>
      Albums: own every player in one art (any finish); rewards at 25, 50, 75 and 100% of the pool, Topps and Locker pay more. Tier masters: own a card of every player of a tier, any art. Kit wall: own
      every club&apos;s alternate and era kits. Progress comes from your binder; each reward is claimed once.
    </p>
  </details>
);

interface AlbumsProps {
  goals: Goals;
  state: CollectionState;
}

/**
 * Collection goals beyond sets: art albums, tier masters and the kit wall. Every count comes from the live pool and
 * the kit tables; progress is read from the binder, only the claims are stored (CollectionState.setsClaimed).
 */
const Albums = ({ goals, state }: AlbumsProps) => {
  const [view, setView] = useState<View>('albums');
  const claimed = useMemo(() => new Set(state.setsClaimed ?? []), [state.setsClaimed]);
  const claim = (id: string, label: string, r: GoalReward, ready: boolean) => {
    if (claimGoal(id, label, r, ready)) toast.success(label, { description: `+${fmtCoins(r.coins)} coins and ${packLine(r.packs)}.` });
    else toast('Not ready yet.');
  };

  const wallHave = goals.wall.filter((k) => goals.wallOwned.has(k.key)).length;
  const wallDone = goals.wall.length > 0 && wallHave === goals.wall.length;
  const clubs = useMemo(() => {
    const m = new Map<string, { have: number; total: number }>();
    goals.wall.forEach((k) => {
      const e = m.get(k.team) ?? { have: 0, total: 0 };
      e.total += 1;
      if (goals.wallOwned.has(k.key)) e.have += 1;
      m.set(k.team, e);
    });
    return [...m.entries()].sort(([, a], [, b]) => b.have / b.total - a.have / a.total || b.total - a.total);
  }, [goals.wall, goals.wallOwned]);

  return (
    <div>
      <div className="ec-filters" role="group" aria-label="Goal type">
        {VIEWS.map((v) => (
          <button key={v.key} type="button" className={cn('cd-chip', view === v.key && 'is-on')} style={{ ['--cd-tier' as string]: 'hsl(var(--gold))' }} aria-pressed={view === v.key} onClick={() => setView(v.key)}>
            {v.label}
          </button>
        ))}
      </div>
      <AlbumsInfo />

      {view === 'albums' && (
        <ul className="ec-sets" aria-label="Art albums">
          {ALBUM_ARTS.map((art: Variant) => {
            const { have, total } = albumProgress(art, goals.allKeys, state.cards);
            const name = VARIANTS.find((v) => v.key === art)!.label;
            return (
              <li key={art} className="ec-set ec-goal" style={{ ['--t1' as string]: art === 'number' ? '200 80% 55%' : art === 'jersey' ? '135 55% 45%' : art === 'topps' ? '28 85% 55%' : '270 60% 62%' }}>
                <p className="ec-kicker">Art album</p>
                <h3 className="ec-set__title mt-1">{name}</h3>
                <div className="mt-2 flex items-center gap-2">
                  <span className="ec-bar relative flex-1" role="progressbar" aria-label={`${name}: ${have} of ${total} players`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={have}>
                    <i className="mo-grow" style={{ width: `${(have / Math.max(1, total)) * 100}%` }} />
                  </span>
                  <span className="font-mono text-xs tabular-nums">
                    {have}/{total}
                  </span>
                </div>
                <ul className="ec-steps">
                  {ALBUM_STEPS.map((st) => {
                    const need = Math.ceil((total * st.pct) / 100);
                    const reached = total > 0 && have >= need;
                    const id = albumClaimId(art, st.pct);
                    const was = claimed.has(id);
                    const r = albumReward(art, st.pct);
                    return (
                      <li key={st.pct} className={cn('ec-step', reached && !was && 'is-ready', was && 'is-claimed')}>
                        <span className="ec-step__pct">{st.pct}%</span>
                        <span className="ec-step__n font-mono">{need}</span>
                        <RewardChips r={r} />
                        {was ? (
                          <span className="ec-stamp">Claimed</span>
                        ) : reached ? (
                          <button type="button" className="ec-btn ec-btn--gold ec-btn--sm" onClick={() => claim(id, `${name} album ${st.pct}%`, r, reached)}>
                            Claim
                          </button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">{need - have} to go</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ul>
      )}

      {view === 'masters' && (
        <ul className="ec-sets" aria-label="Tier masters">
          {[...TIERS].reverse().map((t) => {
            const tier: Tier = t.key;
            const { have, total } = masterProgress(goals.byTier[tier], state.cards);
            const id = masterClaimId(tier);
            const was = claimed.has(id);
            const done = total > 0 && have === total;
            const r = MASTER_REWARDS[tier];
            return (
              <li key={tier} className={cn('ec-set ec-goal', done && !was && 'is-ready', was && 'is-claimed')}>
                <p className="ec-kicker flex items-center gap-1.5">
                  <span className={cn('col-dot', `col-gem--${tier}`)} aria-hidden="true" />
                  Tier master
                </p>
                <h3 className="ec-set__title mt-1">All {total} {tierLabel(tier)}s</h3>
                <div className="mt-2 flex items-center gap-2">
                  <span className="ec-bar flex-1" role="progressbar" aria-label={`${tierLabel(tier)}: ${have} of ${total} players`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={have}>
                    <i className="mo-grow" style={{ width: `${(have / Math.max(1, total)) * 100}%` }} />
                  </span>
                  <span className="font-mono text-xs tabular-nums">
                    {have}/{total}
                  </span>
                </div>
                <div className="mt-2">
                  <RewardChips r={r} />
                </div>
                <div className="mt-2.5">
                  {was ? (
                    <span className="ec-stamp">Claimed</span>
                  ) : done ? (
                    <button type="button" className="ec-btn ec-btn--gold ec-btn--sm" onClick={() => claim(id, `${tierLabel(tier)} master`, r, done)}>
                      Claim reward
                    </button>
                  ) : (
                    <span className="text-xs text-muted-foreground">{total - have} to go</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {view === 'wall' && (
        <div className="ec-set ec-goal mt-3" data-wall>
          <p className="ec-kicker">Kit wall</p>
          <h3 className="ec-set__title mt-1">Every alternate and throwback</h3>
          <div className="mt-2 flex items-center gap-2">
            <span className="ec-bar flex-1" role="progressbar" aria-label={`Kits: ${wallHave} of ${goals.wall.length}`} aria-valuemin={0} aria-valuemax={goals.wall.length} aria-valuenow={wallHave}>
              <i className="mo-grow" style={{ width: `${(wallHave / Math.max(1, goals.wall.length)) * 100}%` }} />
            </span>
            <span className="font-mono text-xs tabular-nums">
              {wallHave}/{goals.wall.length}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <RewardChips r={KIT_WALL_REWARD} />
            {claimed.has(KIT_WALL_ID) ? (
              <span className="ec-stamp">Claimed</span>
            ) : wallDone ? (
              <button type="button" className="ec-btn ec-btn--gold ec-btn--sm" onClick={() => claim(KIT_WALL_ID, 'Kit wall', KIT_WALL_REWARD, wallDone)}>
                Claim reward
              </button>
            ) : null}
          </div>
          <ul className="ec-wall" aria-label="Clubs">
            {clubs.map(([id, c]) => {
              const team = getNFLTeamById(id);
              return (
                <li key={id} className={cn('ec-wall__club', c.have === c.total && 'is-done')} title={`${team?.fullName ?? id}: ${c.have} of ${c.total} kits`}>
                  {team && <TeamLogo team={team} size={36} decorative />}
                  <span className="ec-wall__pips" aria-hidden="true">
                    {Array.from({ length: c.total }, (_, i) => (
                      <i key={i} className={i < c.have ? 'on' : ''} />
                    ))}
                  </span>
                  <span className="sr-only">
                    {team?.name ?? id}: {c.have} of {c.total} kits
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};

export default Albums;
