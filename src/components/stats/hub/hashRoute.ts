import { flushSync } from 'react-dom';
import { createContext, startTransition, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { afterBack, isOwnPop, overlayOnTop } from '@/utils/overlayHistory';

/**
 * Tiny hash router for the single-page hub. The URL hash mirrors the visible page so tabs are linkable
 * and the back button works:
 *
 *   #games                       top-level tab (games, stats, season, hof, collection, timeline, office)
 *   #stats/teams                 Stats sub-tab (players, teams, graphs, h2h, deepdive)
 *   #stats/players/leaders       ...plus a section id to scroll to inside the sub-tab
 *   #stats/deepdive?p=QB:Name    Player Deep Dive with a player preselected
 *   #stats/graphs?gx=ya&gy=intPct&pos=QB    Graph Builder on a shared chart (stats/graph/graphConfig);
 *                                            the old #stats/players?gx=… links land there too
 *   #lab?t=<lineup>              Team Lab with a lineup (utils/teamLab encodeLineup)
 *
 * Old in-page anchors (#leaders, #head-to-head, #comp-finder, ...) and the retired #teams tab still resolve.
 * Unknown hashes are ignored (the current page stays), so plain in-page anchors keep working.
 */

export const STATS_SUBS = ['home', 'players', 'teams', 'graphs', 'h2h', 'deepdive', 'clock'] as const;
export type StatsSub = (typeof STATS_SUBS)[number];

/** Internal tab ids (as used by Header / Index) → hash names. */
const TAB_TO_HASH: Record<string, string> = { career: 'stats' };
const HASH_TO_TAB: Record<string, string> = { stats: 'career', arcade: 'games' };
const KNOWN_TABS = new Set(['games', 'career', 'season', 'lab', 'hof', 'collection', 'timeline', 'office']);

/**
 * The retired Insights sub-tab (stats front page redesign): each of its sections now lives on Home or Graphs, so every
 * #stats/insights[/<section>] link and old anchor lands there. `section` is an element id on the target page.
 */
const INSIGHT_HOME: Record<string, { sub: StatsSub; section?: string }> = {
  'record-book': { sub: 'home', section: 'record-book' },
  analytics: { sub: 'home', section: 'analytics' },
  'hidden-gems': { sub: 'home', section: 'hidden-gems' },
  landscape: { sub: 'graphs', section: 'landscape' },
  'league-shape': { sub: 'graphs', section: 'league-shape' },
  efficiency: { sub: 'graphs', section: 'efficiency' },
};
/** Where a #stats/insights[/<section>] link lands now */
const insightsRoute = (section?: string): { sub: StatsSub; section?: string } => (section && INSIGHT_HOME[section]) || { sub: 'home' };

/** Legacy section anchors from the old one-page Stats layout → where they live now. */
const LEGACY_SECTIONS: Record<string, { sub: StatsSub; section?: string }> = {
  'record-book': INSIGHT_HOME['record-book'],
  efficiency: INSIGHT_HOME.efficiency,
  leaders: { sub: 'players', section: 'leaders' },
  tables: { sub: 'players', section: 'tables' },
  analytics: INSIGHT_HOME.analytics,
  advanced: INSIGHT_HOME.analytics,
  'head-to-head': { sub: 'h2h' },
  'comp-finder': { sub: 'deepdive' },
};

export interface Route {
  tab: string;
  sub?: StatsSub;
  section?: string;
  /** Player key ("POS:Name") for Comps / Map deep links. */
  p?: string;
  /** Team Lab lineup (encodeLineup) */
  t?: string;
  /** Other Stats query params, e.g. the Graph Builder's gx / gy / pos (stats/graph/graphConfig GRAPH_PARAMS). */
  q?: Record<string, string>;
}

const isSub = (s: string | undefined): s is StatsSub => !!s && (STATS_SUBS as readonly string[]).includes(s);

export const parseHash = (hash: string): Route | null => {
  const raw = hash.replace(/^#\/?/, '');
  if (!raw) return null;
  const [path, query = ''] = raw.split('?');
  const segs = path.split('/').map((s) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  });
  const params = new URLSearchParams(query);
  const p = params.get('p') || undefined;
  const head = segs[0].toLowerCase();

  // #season/club?c=<Club>&tab=… is the club page overlay (ClubSeasonHost), never a page of its own: the page under it stays
  if (segs[1] === 'club' && params.get('c')) return null;

  if (head === 'teams') return { tab: 'career', sub: 'teams' };
  if (LEGACY_SECTIONS[head]) return { tab: 'career', ...LEGACY_SECTIONS[head] };

  const tab = HASH_TO_TAB[head] ?? head;
  if (!KNOWN_TABS.has(tab)) return null;
  if (tab === 'career') {
    const alias: Record<string, StatsSub> = { compare: 'h2h', comps: 'deepdive', 'deep-dive': 'deepdive', graph: 'graphs', 'graph-builder': 'graphs' };
    // The Analytics Lab now lives on the Players sub-tab
    // The Analytics Lab lives on Home; the retired Insights sub-tab and old #stats/players/<analytics section> links land on Home or Graphs
    if (segs[1] === 'advanced') return { tab, ...INSIGHT_HOME.analytics, p };
    if (segs[1] === 'insights') return { tab, ...insightsRoute(segs[2]), p };
    if (segs[1] === 'players' && segs[2] && INSIGHT_HOME[segs[2]]) return { tab, ...INSIGHT_HOME[segs[2]], p };
    const sub = isSub(segs[1]) ? segs[1] : alias[segs[1]];
    const q: Record<string, string> = {};
    params.forEach((v, k) => {
      if (k !== 'p') q[k] = v;
    });
    // Graph Builder links from before the Graphs tab (#stats/players?gx=…) open the Graphs tab.
    if (q.gx && q.gy && (!sub || sub === 'players')) return { tab, sub: 'graphs', q };
    return Object.keys(q).length ? { tab, sub, section: segs[2] || undefined, p, q } : { tab, sub, section: segs[2] || undefined, p };
  }
  const t = params.get('t') || undefined;
  return t ? { tab, p, t } : { tab, p };
};

export const buildHash = (r: Route): string => {
  let h = `#${TAB_TO_HASH[r.tab] ?? r.tab}`;
  if (r.tab === 'career' && r.sub) {
    h += `/${r.sub}`;
    if (r.section) h += `/${encodeURIComponent(r.section)}`;
  }
  if (r.p) h += `?p=${encodeURIComponent(r.p)}`;
  if (r.t) h += `${r.p ? '&' : '?'}t=${encodeURIComponent(r.t).replace(/%20/g, '+')}`;
  if (r.tab === 'career' && r.q) {
    const qs = new URLSearchParams(r.q).toString();
    if (qs) h += `${h.includes('?') ? '&' : '?'}${qs}`;
  }
  return h;
};

const sameRoute = (a: Route, b: Route) => buildHash(a) === buildHash(b);

/*
 * Scroll position per page, like a native app: a page you go to opens at its top, at once (no visible scroll travel);
 * Back and Forward put each page back where you left it. The browser's own restoration is off (it restores before
 * a lazy page has its height, then the page jumps). Each history entry carries an id in history.state ({ rv }), and
 * the scroll position is saved under it when you leave.
 */
type NavKind = 'push' | 'pop' | 'replace' | 'init';
let navKind: NavKind = 'init';
/** How the latest route change came about (views use it: a sub-tab change from Back must not scroll itself). */
export const lastNavKind = () => navKind;
/**
 * Which way the latest page change moves, one rule for every kind of change (tabs, sub-tabs, players, Back):
 * Back (browser Back, a "← Stats" chip, the edge swipe) is -1, the page enters from the left; Forward and every page
 * opened on top of another (a Deep Dive) is 1, from the right. 0 = a plain move along a bar (the bottom bar's tab
 * order, a sub-bar's order), which each bar resolves with its own index. Read while rendering, like navKind.
 */
let navDir: -1 | 0 | 1 = 0;
export const lastNavDir = () => navDir;
/** A page opened on top of the one you were on (not a bar tab): it always enters from the right */
const isDeeper = (r: Route) => r.tab === 'career' && r.sub === 'deepdive';
/** The bottom bar's left-to-right order: a tab change slides in from the side of the tab it came from */
export const VIEW_ORDER = ['season', 'career', 'games', 'collection', 'hof', 'lab', 'timeline', 'office'];
const VIEW_ORDER_OF = (tab: string) => VIEW_ORDER.indexOf(tab);
type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { finished: Promise<unknown>; updateCallbackDone: Promise<unknown> };
};
/** Top-level tab swaps cross-fade as a View Transition on <main> only. Not when the browser lacks the API, when the
 *  reader prefers reduced motion (the CSS fade stays), or on touch screens (the browser holds the screen still while the
 *  new page renders inside the transition: there the old page stays live and the new one slides in with its CSS entrance). */
const canViewTransition = () =>
  typeof document !== 'undefined' &&
  typeof (document as ViewTransitionDoc).startViewTransition === 'function' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
  !window.matchMedia('(pointer: coarse)').matches;
const saved = new Map<number, number>();
let entrySeq = 0;
const entryId = (): number => {
  const st = window.history.state as { rv?: number } | null;
  if (st && typeof st.rv === 'number') {
    entrySeq = Math.max(entrySeq, st.rv);
    return st.rv;
  }
  const id = ++entrySeq;
  window.history.replaceState({ ...(st ?? {}), rv: id }, '');
  return id;
};
/** The first entry this page load made or found: anything above it is an in-app page Back can return to */
let firstEntry = 0;
/** Is there an earlier page of this app in the history (so Back stays in the app)? */
export const canGoBackInApp = () => {
  const st = typeof window === 'undefined' ? null : (window.history.state as { rv?: number } | null);
  return !!st && typeof st.rv === 'number' && firstEntry > 0 && st.rv > firstEntry;
};
/** Jump with no smooth travel, whatever the stylesheet says */
const jump = (y: number) => window.scrollTo({ top: y, left: 0, behavior: 'instant' as ScrollBehavior });

/**
 * The current route, kept in sync with the URL hash. `navigate` pushes a history entry (or replaces with
 * `{ replace: true }`). Re-navigating to the Stats tab without a sub-tab returns to the last one used.
 *
 * Route changes render as a transition: the old page stays up (and responsive) while the new one renders or its
 * lazy chunk loads, so a fast switch never flashes a skeleton and a slow one never blocks the tap. `target` is the
 * route being switched to, updated at once, for the nav highlights. Replacements (a view syncing its own state to the
 * URL) apply at once.
 *
 * Scroll: a new top-level page starts at its top, set in the same commit that shows it (before the paint); within the
 * Stats tab the hub keeps its own rule (StatsHub: back to the panel's top). Back / Forward restore the saved position,
 * following a lazy page as it grows until it is tall enough (or the reader scrolls).
 */
export const useHashRoute = (defaultTab = 'games', ready?: (tab: string) => boolean) => {
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const lastSub = useRef<StatsSub>('home');
  const read = useCallback((): Route => {
    const r = typeof window === 'undefined' ? null : parseHash(window.location.hash);
    return r ?? { tab: defaultTab };
  }, [defaultTab]);
  const [route, setRoute] = useState<Route>(() => {
    const r = read();
    return r.tab === 'career' && !r.sub ? { ...r, sub: 'home' } : r;
  });
  const [target, setTarget] = useState<Route>(route);
  if (route.sub) lastSub.current = route.sub;
  // The latest route asked for (ahead of `route` while a transition is pending)
  const targetRef = useRef(route);
  // The history entry on screen, and what to do with the scroll once the next route commits
  const current = useRef(0);
  const pendingScroll = useRef<{ kind: 'top' | 'restore'; y: number } | null>(null);
  const show = useCallback((next: Route, urgent = false) => {
    const prevTab = targetRef.current.tab;
    targetRef.current = next;
    setTarget(next);
    if (urgent) return setRoute(next);
    // (a Back uses the CSS entrance)
    if (next.tab !== prevTab && readyRef.current?.(next.tab) && canViewTransition() && navKind !== 'pop') {
      const root = document.documentElement;
      const a = VIEW_ORDER_OF(prevTab), b = VIEW_ORDER_OF(next.tab);
      root.dataset.vtDir = String(navDir !== 0 ? navDir : a < 0 || b < 0 ? 1 : Math.sign(b - a));
      root.classList.add('rv-vt');
      const done = () => {
        // the transition already slid the new page in: its own entrances (held off by html.rv-vt) must not start now
        document.querySelectorAll('.rv-view-in').forEach((el) => el.classList.add('rv-view-done'));
        root.classList.remove('rv-vt');
        delete root.dataset.vtDir;
      };
      try {
        const vt = (document as ViewTransitionDoc).startViewTransition!(() => {
          flushSync(() => setRoute(next));
        });
        vt.finished.then(done, done);
        vt.updateCallbackDone.catch(() => undefined);
        return;
      } catch {
        done();
      }
    }
    startTransition(() => setRoute(next));
  }, []);

  useEffect(() => {
    try {
      window.history.scrollRestoration = 'manual';
    } catch {
      /* not supported */
    }
    current.current = entryId();
    if (!firstEntry) firstEntry = current.current;
  }, []);

  useEffect(() => {
    const sync = (e?: Event) => {
      if (e && isOwnPop(e)) return; // an overlay's own Back: the page under it is the page already shown
      // popstate and hashchange both fire for one Back: only the first one counts
      // an entry this app never stamped is a new page (a hash set by a link), not a trip through history
      const stamped = (window.history.state as { rv?: number } | null)?.rv;
      const fresh = typeof stamped !== 'number';
      const id = entryId();
      const entered = id !== current.current;
      const dir: -1 | 1 = fresh ? 1 : id < current.current ? -1 : 1;
      if (entered) {
        saved.set(current.current, window.scrollY);
        current.current = id;
      }
      const r = parseHash(window.location.hash);
      if (!r) return; // plain anchor: stay where we are (the browser jumps to it)
      const next = r.tab === 'career' && !r.sub ? { ...r, sub: lastSub.current } : r;
      if (sameRoute(next, targetRef.current)) return;
      navDir = entered ? (fresh ? (isDeeper(next) ? 1 : 0) : dir) : 0;
      if (entered) {
        const y = saved.get(id);
        navKind = 'pop';
        pendingScroll.current = y != null ? { kind: 'restore', y } : { kind: 'top', y: 0 };
      }
      show(next);
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, [show]);

  const navigate = useCallback((to: Route, opts?: { replace?: boolean }) => {
    const next: Route = to.tab === 'career' && !to.sub ? { ...to, sub: lastSub.current } : to;
    const hash = buildHash(next);
    const changed = !sameRoute(next, targetRef.current);
    if (hash !== window.location.hash) {
      if (!opts?.replace) saved.set(current.current, window.scrollY);
      const id = opts?.replace ? 0 : ++entrySeq;
      if (id) current.current = id;
      // Written once an overlay's own Back that is still in flight has landed (a card closing as this route opens), so
      // that Back neither takes the write nor pops the new page
      afterBack(() => {
        if (hash === window.location.hash) return;
        if (opts?.replace) {
          // A replacement made from inside an overlay (a Deep Dive pick in the skill leaderboard sheet or the search
          // sheet) takes the overlay's entry over: drop its `ov` mark, so the overlay closing does not pop the new route
          // (owner: picking a player "just reloads the current player")
          const st = (window.history.state ?? {}) as Record<string, unknown>;
          if ('ov' in st) {
            const rest = { ...st };
            delete rest.ov;
            window.history.replaceState(rest, '', hash);
          } else window.history.replaceState(st, '', hash);
        } else if (overlayOnTop()) {
          // An open overlay's entry (utils/overlayHistory) is replaced, not stacked on: Back from the new page returns
          // to the page under the overlay, never to a duplicate of it
          window.history.replaceState({ rv: id }, '', hash);
        } else window.history.pushState({ rv: id }, '', hash);
      });
    }
    if (next.sub) lastSub.current = next.sub;
    if (changed) {
      navKind = opts?.replace ? 'replace' : 'push';
      navDir = opts?.replace ? 0 : isDeeper(next) ? 1 : 0;
      // A new top-level page opens at its top (sections and Stats sub-tabs place themselves)
      pendingScroll.current = !opts?.replace && next.tab !== targetRef.current.tab ? { kind: 'top', y: 0 } : null;
    }
    // Replacements keep a view's own state in the URL (a chart, the Deep Dive player, a section): those stay urgent
    if (changed) show(next, !!opts?.replace);
    // a new page (not a filter replacing state) lets its blocks cascade in again (motion/Reveal useAutoReveal)
    if (changed && !opts?.replace) window.dispatchEvent(new Event('rv:page'));
  }, [show]);

  // Apply the scroll in the commit that shows the new route, before it paints
  const routeHash = buildHash(route);
  // the new page is in the DOM (the edge swipe waits for this to put <main> back)
  useLayoutEffect(() => {
    window.dispatchEvent(new Event('rv:routed'));
    // the direction belongs to this page change only: a later pane switch inside the page moves by its own bar
    navDir = 0;
  }, [routeHash]);
  useLayoutEffect(() => {
    const want = pendingScroll.current;
    if (!want || buildHash(targetRef.current) !== routeHash) return;
    pendingScroll.current = null;
    jump(want.y);
    if (want.kind !== 'restore' || Math.abs(window.scrollY - want.y) < 2) return;
    // The page is still short (lazy parts loading): follow it as it grows, until it fits, the reader scrolls, or 2 s
    let done = false;
    const stop = () => {
      if (done) return;
      done = true;
      ro?.disconnect();
      window.clearTimeout(timer);
      ['wheel', 'touchstart', 'keydown'].forEach((t) => window.removeEventListener(t, stop));
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
      jump(want.y);
      if (Math.abs(window.scrollY - want.y) < 2) stop();
    }) : null;
    ro?.observe(document.body);
    const timer = window.setTimeout(stop, 2000);
    ['wheel', 'touchstart', 'keydown'].forEach((t) => window.addEventListener(t, stop, { passive: true }));
    return stop;
  }, [routeHash]);

  return { route, target, navigate };
};

export type Navigate = (to: Route, opts?: { replace?: boolean }) => void;

/** Route + navigate for pages under Index (Stats hub, Map). Index provides it. */
export const HubRouteContext = createContext<{ route: Route; target?: Route; navigate: Navigate }>({
  route: { tab: 'games' },
  navigate: () => undefined,
});

export const useHubRoute = () => useContext(HubRouteContext);

/**
 * The route being switched to (ahead of `route` while a transition renders), for the nav highlights. Its own context:
 * a tap updates it at once, and only the highlights re-render then, not every page that reads the route (a tab switch
 * used to re-render the whole old page in the tap's frame, before the new one even started).
 */
export const HubTargetContext = createContext<Route | undefined>(undefined);
export const useHubTarget = () => useContext(HubTargetContext);
