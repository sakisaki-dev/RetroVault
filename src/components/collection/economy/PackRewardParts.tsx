import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';
import type { CollectionState } from '@/utils/collection';
import { activeReveal, confettiOn, rewardUnlocked, setConfetti, setCosmetic, setWalkouts, setWalkoutsDemo, walkoutsOn, type CosmeticKind, type Milestone } from '@/utils/economy';
import { dropLinkDemo } from '../packRewards';
import { SLASH_INFO, type SlashKind } from '../slasher';
import './packRewards.css';

/*
 * The Milestones tiles for the pack rewards (wrapper skins, slashers, walkout reveal, pull confetti) and the pack settings
 * (Walkouts, Reveal). Kept apart from Milestones.tsx: that page lays the tiles out, this file says what each one shows and does.
 */

/** A reward tile. A pack wrapper is not its own milestone for field / led / wax / ice (it comes with the card back of the
 *  same key), so it is shown as a second tile of that milestone: same id, same threshold, `kind: 'wrapper'`. */
export type Tile = Omit<Milestone, 'kind'> & { kind: Milestone['kind'] };

/** The wrapper that comes with each card back (the field and led wrappers became Playbook and Fan cam) */
const BACK_WRAP: Record<string, string> = { field: 'Playbook', led: 'Fan cam', wax: 'Wax pack', ice: 'Black ice' };
/** Every milestone as a tile, with a wrapper tile after each card back */
export const withWrapperTiles = (list: Milestone[]): Tile[] =>
  list.flatMap((m): Tile[] => (m.kind === 'back' ? [m, { ...m, kind: 'wrapper', label: `${BACK_WRAP[m.key] ?? m.label} wrapper`, blurb: `Comes with the ${m.label} back.` }] : [m]));

export const WrapperChip = ({ skin }: { skin: string }) => (
  <span className={cn('rw-wrap', 'rw-wrap--solo', `rw-wrap--${skin}`)} aria-hidden="true">
    <i />
    <b>RV</b>
  </span>
);

export const TearPreview = ({ kind }: { kind?: string }) => (
  <div className="rw-tear" aria-hidden="true" style={{ ['--sw' as string]: (SLASH_INFO[kind as SlashKind] ?? SLASH_INFO.blade).swatch } as CSSProperties}>
    <div className="rw-tear__pack">
      <b>RV</b>
    </div>
    <i className="rw-tear__chalk" style={{ background: 'var(--sw)' }} />
    <i className="rw-tear__dust" />
  </div>
);

const CONFETTI = ['#ffc83d', '#e8364a', '#2f9bff', '#ffffff', '#3ecf6a', '#b36bff'];
export const ConfettiPreview = ({ on }: { on: boolean }) => (
  <div className={cn('rw-conf', on && 'is-on')} aria-hidden="true">
    {Array.from({ length: 22 }, (_, i) => (
      <i key={i} style={{ left: `${(i * 37) % 100}%`, background: CONFETTI[i % CONFETTI.length], animationDelay: `${((i * 53) % 100) / 60}s`, ['--dx' as string]: `${((i * 29) % 30) - 15}px` } as CSSProperties} />
    ))}
    <span className="rw-conf__badge">LEGENDARY</span>
  </div>
);

/** The preview for a pack reward tile, or null for any other kind */
export const packRewardPreview = (m: Tile, state: CollectionState) => {
  switch (m.kind) {
    case 'wrapper':
      return <WrapperChip skin={m.key} />;
    case 'tear':
      return <TearPreview kind={m.key} />;
    case 'reveal':
      return <TearPreview kind="blade" />;
    case 'confetti':
      return <ConfettiPreview on={confettiOn(state)} />;
    default:
      return null;
  }
};

/** Is this pack reward the one in use? (confetti: switched on) */
export const packRewardOn = (m: Tile, active: Partial<Record<CosmeticKind, string | undefined>>, state: CollectionState, open: boolean) =>
  m.kind === 'confetti' ? open && confettiOn(state) : (m.kind === 'wrapper' || m.kind === 'tear' || m.kind === 'reveal') && active[m.kind] === m.key;

/** The switch under a pack reward tile, or null for any other kind */
export const packRewardAction = (m: Tile, active: Partial<Record<CosmeticKind, string | undefined>>, state: CollectionState) => {
  if (m.kind === 'wrapper' || m.kind === 'tear' || m.kind === 'reveal') {
    const on = active[m.kind] === m.key;
    return (
      <button type="button" className={cn('ec-btn ec-btn--sm', on ? 'ec-btn--ghost' : 'ec-btn--gold')} aria-pressed={on} onClick={() => setCosmetic(m.kind as CosmeticKind, on ? null : m.key)}>
        {on ? 'In use · switch off' : 'Use it'}
      </button>
    );
  }
  if (m.kind === 'confetti') {
    const on = confettiOn(state);
    return (
      <button type="button" className={cn('ec-btn ec-btn--sm', on ? 'ec-btn--ghost' : 'ec-btn--gold')} aria-pressed={on} onClick={() => setConfetti(!on)}>
        {on ? 'On · switch off' : 'Switch on'}
      </button>
    );
  }
  return null;
};

/** Walkouts on / off and how a big card arrives (Off, Hold, Slash, Scratch) */
export const PackSettings = ({ state }: { state: CollectionState }) => {
  const walkouts = walkoutsOn(state);
  const cur = activeReveal(state) ?? 'hold';
  return (
    <section aria-label="Pack settings" className="rounded-lg border border-line bg-card/40 p-3">
      <h3 className="font-display text-lg font-extrabold uppercase">Walkouts</h3>
      <p className="rw-card__note">The show for big pulls. Off skips it.</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Walkouts">
        {([[true, 'On'], [false, 'Off']] as const).map(([v, label]) => (
          <button key={label} type="button" aria-pressed={walkouts === v} className={cn('ec-btn ec-btn--sm', walkouts === v ? 'ec-btn--gold' : 'ec-btn--ghost')} onClick={() => (dropLinkDemo('walkout'), setWalkoutsDemo(undefined), setWalkouts(v))}>
            {label}
          </button>
        ))}
      </div>
      <h3 className="mt-3 font-display text-lg font-extrabold uppercase">Reveal</h3>
      <p className="rw-card__note">How a big card arrives. Off: it just flips in.</p>
      <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Walkout reveal">
        {([['off', 'Off', true], ['hold', 'Hold', true], ['slash', 'Slash', rewardUnlocked(state, 'reveal', 'slash')], ['scratch', 'Scratch', rewardUnlocked(state, 'reveal', 'scratch')]] as const).map(([id, label, ok]) => (
          <button key={id} type="button" disabled={!ok} aria-pressed={cur === id} className={cn('ec-btn ec-btn--sm', cur === id ? 'ec-btn--gold' : 'ec-btn--ghost')} onClick={() => (dropLinkDemo('reveal'), setCosmetic('reveal', id === 'hold' ? null : id))}>
            {label}
          </button>
        ))}
      </div>
    </section>
  );
};
