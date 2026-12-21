import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Building2, ChartScatter, Hourglass, Radar, Swords, Users } from 'lucide-react';
import type { Player } from '@/types/player';
import PlayerSearchSelect from '../../PlayerSearchSelect';
import { openInCompFinder } from '../comps/compFinderLink';
import { usePrefersReducedMotion } from '../analytics/viz';
import { keyOf } from '../records';
import { buildHash, lastNavKind, useHubTarget, type StatsSub } from './hashRoute';
import { PageTabs } from '@/components/nav/PageTabs';
import '@/styles/interact.css';

const SUB_TABS: { id: StatsSub; label: string; short: string; Icon: typeof Users; blurb: string }[] = [
  { id: 'players', label: 'Players', short: 'Players', Icon: Users, blurb: 'Records, full stat tables, advanced analytics and leaders' },
  { id: 'teams', label: 'Teams', short: 'Teams', Icon: Building2, blurb: 'Every franchise and its roster' },
  { id: 'graphs', label: 'Graphs', short: 'Graphs', Icon: ChartScatter, blurb: 'Graph Builder: any stat against any stat' },
  { id: 'h2h', label: 'Head-to-Head', short: 'H2H', Icon: Swords, blurb: 'Any two players, every stat' },
  { id: 'deepdive', label: 'Deep Dive', short: 'Dive', Icon: Radar, blurb: 'One player, every angle: style, comps and more' },
  { id: 'clock', label: 'The Clock', short: 'Clock', Icon: Hourglass, blurb: 'Farewell Tour, prospects and age curves from the live save' },
];

interface Props {
  sub: StatsSub;
  section?: string;
  onSubChange: (sub: StatsSub) => void;
  players: Player[];
  onOpenPlayer: (p: Player) => void;
  /** Warm a sub-tab's code chunk (hover / focus on its tab); see lazyViews.tsx */
  onPrefetch?: (sub: StatsSub) => void;
  children: ReactNode;
}

// One sorted copy per league array: the search's index is cached on the array it is given, so a fresh sort per mount rebuilt it
const SORTED = new WeakMap<Player[], Player[]>();
const byLegacy = (players: Player[]) => {
  let s = SORTED.get(players);
  if (!s) SORTED.set(players, (s = [...players].sort((a, b) => b.careerLegacy - a.careerLegacy)));
  return s;
};

const px = (v: string) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Stats hub shell: a sticky sub-nav (Players / Teams / Graphs / Head-to-Head / Deep Dive) with a global player
 * search, pinned right under the site header. Content below sees `--site-header-h` as header + sub-nav, so
 * sticky bars inside a sub-tab (e.g. the Head-to-Head scoreboard) sit under both.
 */
let lastOffset = { header: 0, bar: 0 };

const StatsHub = ({ sub, section, onSubChange, players, onOpenPlayer, onPrefetch, children }: Props) => {
  const barRef = useRef<HTMLDivElement | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  // Starts from the last measure (module memory): coming back to Stats then needs no second render just to learn the
  // same two heights, which re-laid out the whole page before its first frame
  const [offset, setOffset] = useState<{ header: number; bar: number }>(() => lastOffset);
  const reduced = usePrefersReducedMotion();
  // The sub-tab being switched to lights up at once (the switch itself renders as a transition; see hashRoute)
  const target = useHubTarget();
  const lit = target?.tab === 'career' && target.sub ? target.sub : sub;
  const sorted = useMemo(() => byLegacy(players), [players]);

  // Track the site header height (published by Header on <html>) and our own bar height.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const measure = () => {
      // Header.tsx sets the variable inline on <html>: read it there (a computed-style read forces a full style recalc)
      const header = px(root.style.getPropertyValue('--site-header-h'));
      const bar = barRef.current?.offsetHeight ?? 0;
      setOffset((o) => (o.header === header && o.bar === bar ? o : (lastOffset = { header, bar })));
    };
    measure();
    const mo = new MutationObserver(measure);
    mo.observe(root, { attributes: true, attributeFilter: ['style'] });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (barRef.current) ro?.observe(barRef.current);
    return () => {
      mo.disconnect();
      ro?.disconnect();
    };
  }, []);

  // In-page jumps (and other agents' scrollIntoView calls) land below both sticky bars.
  const total = offset.header + offset.bar;
  useEffect(() => {
    const root = document.documentElement;
    const prev = root.style.scrollPaddingTop;
    root.style.scrollPaddingTop = `${total + 8}px`;
    return () => {
      root.style.scrollPaddingTop = prev;
    };
  }, [total]);

  // Sub-tab switch: the new panel opens at its top, in the same commit that shows it (no visible scroll travel), if we
  // had scrolled past it. Back / Forward leave the scroll to the router, which restores where the page was left
  // (hashRoute). Sections scroll to themselves (below).
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current || section || lastNavKind() === 'pop') return;
    const top = (rootRef.current?.getBoundingClientRect().top ?? 0) + window.scrollY - offset.header;
    if (window.scrollY > top + 4) window.scrollTo({ top: Math.max(0, top), behavior: 'instant' as ScrollBehavior });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub, section]);

  // Parts of a sub-tab load lazily (lazyViews.tsx), so a section may not exist yet, or may move when a chunk above it
  // lands: wait for it, then keep it aligned while the panel settles (until the user scrolls, or about 3 s).
  useEffect(() => {
    const behavior: ScrollBehavior = reduced ? 'auto' : 'smooth';
    const cleanups: (() => void)[] = [];
    const id = window.requestAnimationFrame(() => {
      if (section && lastNavKind() !== 'pop') {
        const root = rootRef.current;
        let settled = false;
        const align = (b: ScrollBehavior) => document.getElementById(section)?.scrollIntoView({ behavior: b, block: 'start' });
        const stop = () => {
          settled = true;
          cleanups.forEach((f) => f());
        };
        let found = !!document.getElementById(section);
        if (found) align(behavior);
        let height = root?.offsetHeight ?? 0;
        const ro = typeof ResizeObserver !== 'undefined' && root ? new ResizeObserver(() => {
          if (settled || root.offsetHeight === height) return;
          height = root.offsetHeight;
          const now = !!document.getElementById(section);
          if (now) align(found ? 'auto' : behavior);
          found ||= now;
        }) : null;
        if (root) ro?.observe(root);
        const userScroll = () => stop();
        const opts = { passive: true } as const;
        window.addEventListener('wheel', userScroll, opts);
        window.addEventListener('touchmove', userScroll, opts);
        window.addEventListener('keydown', userScroll);
        const timer = window.setTimeout(stop, 3000);
        cleanups.push(() => {
          ro?.disconnect();
          window.removeEventListener('wheel', userScroll);
          window.removeEventListener('touchmove', userScroll);
          window.removeEventListener('keydown', userScroll);
          window.clearTimeout(timer);
        });
        return;
      }
    });
    first.current = false;
    return () => {
      window.cancelAnimationFrame(id);
      cleanups.forEach((f) => f());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub, section]);

  // Swiping (the strip or the page below it) is the site-wide interactive swipe (SwipeNav / utils/swipeSlide.ts): the
  // page follows the finger. The neighbouring sub-tabs' chunks are warmed once the current one is up, so a swipe lands
  // on code that is already there.
  useEffect(() => {
    const i = SUB_TABS.findIndex((t) => t.id === sub);
    const ids = [SUB_TABS[i - 1], SUB_TABS[i + 1]].filter(Boolean).map((t) => t.id);
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => number }).requestIdleCallback;
    const run = () => ids.forEach((id) => onPrefetch?.(id));
    const h = idle ? idle(run) : window.setTimeout(run, 400);
    return () => {
      if (!idle) window.clearTimeout(h);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sub]);

  const tabs = (
    <PageTabs<StatsSub>
      label="Stats sections"
      value={lit}
      onChange={onSubChange}
      onPrefetch={onPrefetch}
      tabs={SUB_TABS.map((t) => ({ value: t.id, label: t.label, short: t.short, Icon: t.Icon, title: t.blurb, href: buildHash({ tab: 'career', sub: t.id }) }))}
    />
  );

  // One control: on Deep Dive the pick loads there; anywhere else it opens the player's card (Deep Dive is one click from the card).
  const search = (
    <div className="min-w-0 [&_[role=combobox]]:h-10">
      <PlayerSearchSelect showOvr
        players={sorted}
        value=""
        onValueChange={(key) => {
          const p = sorted.find((x) => keyOf(x) === key);
          if (!p) return;
          if (sub === 'deepdive') openInCompFinder(p);
          else onOpenPlayer(p);
        }}
        placeholder={sub === 'deepdive' ? 'Deep Dive on a player…' : 'Find a player…'}
        ariaLabel={sub === 'deepdive' ? 'Load a player in the Deep Dive' : "Open a player's card"}
      />
    </div>
  );

  return (
    <div ref={rootRef} className="rv-stats" data-swipe-pending={lit !== sub ? '' : undefined} style={{ ['--stats-bar-h' as string]: `${offset.bar}px` }}>
      <div
        ref={barRef}
        data-chrome-bar
        className="chrome-hide-bar sticky z-40 border-b border-line/70 bg-night/90 backdrop-blur-md supports-[backdrop-filter]:bg-night/75"
        style={{ top: 'var(--site-header-h, 0px)' }}
      >
        <div className="container flex items-center gap-3 py-1.5">
          <span className="hidden shrink-0 font-pixel text-[10px] uppercase text-gold xl:inline" aria-hidden="true">
            Stats
          </span>
          {tabs}
          <div className="hidden w-[min(380px,36vw)] shrink-0 md:block">{search}</div>
        </div>
      </div>
      {/* Small tablets: the search scrolls with the page so the pinned bar stays one row tall (phones use the header search). */}
      <div className="container pt-3 max-sm:hidden md:hidden">{search}</div>

      <div style={total ? { ['--site-header-h' as string]: `${total}px` } : undefined}>{children}</div>
    </div>
  );
};

export default StatsHub;
