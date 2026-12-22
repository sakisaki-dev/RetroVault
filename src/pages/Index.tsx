import { useEdgeSwipeBack } from '@/hooks/useEdgeSwipeBack';
import { useAutoReveal } from '@/components/motion/Reveal';
import { lazyRetry } from '@/utils/lazyRetry';
import { cn } from '@/lib/utils';
import '@/styles/interact.css';
import { Suspense, useCallback, useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { toast } from 'sonner';
import Header from '@/components/Header';
import BottomNav from '@/components/BottomNav';
import { useBootClubColours } from '@/utils/bootClub';
import SwipeNav from '@/components/SwipeNav';
import AddToHomeScreen from '@/components/homescreen/AddToHomeScreen';
import TabFallback from '@/components/TabFallback';
import TabBoundary from '@/components/TabBoundary';
import SearchPending from '@/components/search/SearchPending';
import LazyHost, { whenSettled } from '@/components/LazyHost';
import PullToSearch from '@/components/PullToSearch';
import { OPEN_PLAYER_CARD_EVENT } from '@/utils/playerCardLink';
import { QUICK_SEARCH_EVENT } from '@/utils/quickSearchEvent';
import { PLAY_CEREMONY_EVENT } from '@/utils/hallOfFameWatch';
import TributeHost from '@/components/tribute/TributeHost';
import RivalryHost from '@/components/rivalry/RivalryHost';
import { onRaftersRequest } from '@/utils/raftersLink';
import ClubSeasonHost from '@/components/clubseason/ClubSeasonHost';
import SpriteNameToast from '@/components/hovername/SpriteNameToast';
import ScreensaverHost from '@/components/screensaver/ScreensaverHost';
import { LeagueProvider } from '@/context/LeagueContext';
import { onCompFinderRequest, onHeadToHeadRequest } from '@/components/stats/comps/compFinderLink';
import { HubRouteContext, HubTargetContext, VIEW_ORDER, lastNavDir, lastNavKind, useHashRoute } from '@/components/stats/hub/hashRoute';
import { decodeProgress, importProgress } from '@/utils/deviceSync';

// Hosts nothing needs at first paint: separate chunks, loaded once the line is quiet or when something wakes them
// (components/LazyHost.tsx replays the waking event, so an open request made before the chunk arrived still answers)
const loadQuickSearch = () => import('@/components/QuickPlayerSearch');
const PEEK_WAKE = [OPEN_PLAYER_CARD_EVENT];
const loadPeekLayer = () => import('@/components/peek/PlayerPeek');
const loadUnlockToasts = () => import('@/components/collection/CardUnlockToasts');
const loadLegendExchange = () => import('@/components/collection/LegendExchange');
const loadCeremony = () => import('@/components/ceremony/CeremonyHost');
const QUICK_SEARCH_WAKE = [QUICK_SEARCH_EVENT];
const CEREMONY_WAKE = [PLAY_CEREMONY_EVENT];
const quickSearchKey = (e: KeyboardEvent) => ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' ? QUICK_SEARCH_EVENT : null);

// Every tab is its own chunk, loaded the first time it is opened (the Collection one carries the card art and
// pack opening; the Art lab and Card designs split off again inside it).
const CareerTab = lazyRetry(() => import('@/components/tabs/CareerTab'), 'career');
const HallOfFameTab = lazyRetry(() => import('@/components/tabs/HallOfFameTab'));
const GamesTab = lazyRetry(() => import('@/components/tabs/GamesTab'));
const TimelineTab = lazyRetry(() => import('@/components/tabs/TimelineTab'));
const SeasonTab = lazyRetry(() => import('@/components/tabs/SeasonTab'));
const FrontOfficeTab = lazyRetry(() => import('@/components/tabs/FrontOfficeTab'));
const CollectionTab = lazyRetry(() => import('@/components/tabs/CollectionTab'));
const TeamLabTab = lazyRetry(() => import('@/components/teamlab/TeamLabTab'));

/** Every page cascades in (useAutoReveal); Stats runs its own per sub-tab. */
const OWN_REVEAL_TABS = new Set(['career']);
/** The tabs whose chunk is already here swap with a View Transition (hashRoute); the rest keep the CSS entrance */
const TAB_CHUNKS: Record<string, { loaded: boolean } | undefined> = {
  career: CareerTab, hof: HallOfFameTab, games: GamesTab, timeline: TimelineTab, season: SeasonTab,
  office: FrontOfficeTab, collection: CollectionTab, lab: TeamLabTab,
};
/** The page that opens plays its one entrance (the slide); for its length what sits inside does not start its own (index.css [data-entering]) */
const ENTER_MS = 560;
const enterRef = (inner?: (el: HTMLDivElement | null) => void) => (el: HTMLDivElement | null) => {
  inner?.(el);
  if (!el || el.dataset.entered) return;
  el.dataset.entered = '1';
  el.dataset.entering = '1';
  window.setTimeout(() => delete el.dataset.entering, ENTER_MS);
};

const IndexContent = () => {
  useEdgeSwipeBack();
  useBootClubColours();
  useEffect(() => {
    document.title = 'Retro Vault — League Hub';
  }, []);
  const scrollIn = useAutoReveal<HTMLDivElement>();
  // The visible page lives in the URL hash (#stats/teams, #stats/deepdive?p=…) so it is linkable and Back works.
  const { route, target, navigate } = useHashRoute('season', (tab) => TAB_CHUNKS[tab]?.loaded === true);
  const activeTab = route.tab;
  // Direction of the last tab change (+1: to a tab further right, -1: further left, 0: unknown, a plain fade)
  const viewRef = useRef({ tab: activeTab, dir: 0, back: false });
  if (viewRef.current.tab !== activeTab) {
    const a = VIEW_ORDER.indexOf(viewRef.current.tab);
    const b = VIEW_ORDER.indexOf(activeTab);
    // one rule (hashRoute lastNavDir): Back enters from the left, a page opened on top of another from the right, a tab
    // change by the bar's order (a tab with no place on the bar, from the right)
    const dir = lastNavDir() || (a < 0 || b < 0 ? 1 : Math.sign(b - a));
    viewRef.current = { tab: activeTab, dir, back: lastNavKind() === 'pop' && dir < 0 };
  }
  // target is its own context (hashRoute HubTargetContext): a tap re-renders the nav highlights, never the old page
  const hub = useMemo(() => ({ route, navigate }), [route, navigate]);
  const goTab = useCallback((tab: string) => navigate({ tab }), [navigate]);
  // "Deep Dive" requests (player card, Map, Stats search) open Stats › Deep Dive on that player; the view consumes the
  // pending request itself. Head-to-Head hand-offs open Stats › Head-to-Head.
  // A shared transfer link (#sync=<code>) imports progress from another device, after confirmation
  useEffect(() => {
    const check = () => {
      if (!window.location.hash.startsWith('#sync=')) return;
      const code = window.location.hash;
      navigate({ tab: 'office' }, { replace: true });
      decodeProgress(code)
        .then((data) => {
          const n = Object.keys(data).length;
          if (
            window.confirm(
              `Import ${n} saved item${n === 1 ? '' : 's'} (collection, scores, saved teams) from your other device? This replaces this device's progress.`,
            )
          ) {
            importProgress(data);
            window.location.reload();
          }
        })
        .catch(() => window.alert('That transfer link could not be read.'));
    };
    check();
    window.addEventListener('hashchange', check);
    return () => window.removeEventListener('hashchange', check);
    // Subscribes once; navigate is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The bottom bar's tabs are fetched once the page has settled, one after another, so a first tap never waits on a
  // chunk (a blank, then a loader, then the page: the cold-switch snap)
  useEffect(
    () =>
      whenSettled(() => {
        const loads = [() => import('@/components/tabs/GamesTab'), () => import('@/components/tabs/CareerTab'), () => import('@/components/tabs/CollectionTab'), () => import('@/components/tabs/HallOfFameTab')];
        // Evaluating a big chunk is one long task (100-500 ms at 4x CPU), so the chain goes one chunk per idle slot, only
        // while the user is still, and never starts from a tap: a tap during the burst used to wait behind it (perf)
        let lastInput = performance.now();
        const mark = () => {
          lastInput = performance.now();
        };
        const events = ['pointerdown', 'keydown', 'touchstart', 'touchmove', 'wheel', 'scroll'] as const;
        events.forEach((e) => window.addEventListener(e, mark, { capture: true, passive: true }));
        const quiet = () =>
          new Promise<void>((resolve) => {
            const ric = (window as { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
            const look = () => {
              if (performance.now() - lastInput < 600) return void window.setTimeout(look, 300);
              if (ric) ric(() => resolve(), { timeout: 3000 });
              else window.setTimeout(resolve, 100);
            };
            look();
          });
        loads
          .reduce<Promise<unknown>>(
            (chain, load) =>
              chain
                .then(quiet)
                .then(() => load().catch(() => undefined))
                .then(() => new Promise((r) => window.setTimeout(r, 60))),
            Promise.resolve(),
          )
          .then(() => events.forEach((e) => window.removeEventListener(e, mark, { capture: true } as EventListenerOptions)));
      }, undefined, false),
    [],
  );
  // One-time pack gifts (collection.ts AUTO_GIFTS): granted once per device on the first load of a build that has them
  useEffect(() => {
    // the collection module (cards, packs, autographs) is not in the entry bundle: asked for once the page is up
    let dead = false;
    const cancel = whenSettled(() => import('@/utils/collection').then(({ GIFTS, giftSummary, redeemAutoGifts }) => {
      if (dead) return;
      redeemAutoGifts().forEach((id) =>
        toast.success(`New packs added: ${giftSummary(id)}`, {
          description: `${GIFTS[id].label} for the new card art, uniforms and poses.`,
          duration: 12000,
          action: { label: 'Open', onClick: () => navigate({ tab: 'collection' }) },
        }),
      );
    }));
    return () => {
      dead = true;
      cancel();
    };
    // Once per load; navigate is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const offDive = onCompFinderRequest((key) => {
      navigate({ tab: 'career', sub: 'deepdive', p: key || undefined });
    });
    const offH2H = onHeadToHeadRequest(() => navigate({ tab: 'career', sub: 'h2h' }));
    // A retired number's strip on the player card opens that club's rafters (Hall of Fame tab, Rafters section)
    const offRafters = onRaftersRequest(() => navigate({ tab: 'hof' }));
    return () => {
      offDive();
      offH2H();
      offRafters();
    };
  }, [navigate]);

  // The page itself only re-renders when the shown tab changes: the tap's urgent update (the bar's highlight, the
  // pill) stays a few small components, so the bar's own motion starts in the tap's frame
  const viewDir = viewRef.current.dir;
  const viewRefCb = useMemo(() => enterRef(OWN_REVEAL_TABS.has(activeTab) ? undefined : scrollIn), [activeTab, scrollIn]);
  const view = useMemo(
    () => (
      <div key={activeTab} style={{ '--view-dir': viewDir } as CSSProperties} data-view-dir={viewDir || undefined} data-back={viewRef.current.back ? 'page' : undefined} ref={viewRefCb} className={cn(OWN_REVEAL_TABS.has(activeTab) ? 'rv-view-in' : 'rv-view-in rv-view-fade')}>
        {activeTab === 'career' && <CareerTab />}
        {activeTab === 'lab' && <TeamLabTab />}
        {activeTab === 'hof' && <HallOfFameTab />}
        {activeTab === 'collection' && <CollectionTab />}
        {activeTab === 'season' && <SeasonTab />}
        {activeTab === 'timeline' && <TimelineTab />}
        {activeTab === 'office' && <FrontOfficeTab />}
        {activeTab === 'games' && <GamesTab />}
      </div>
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTab, viewDir, scrollIn, viewRefCb],
  );

  return (
    <>
      <div className="min-h-screen flex flex-col">
        <Header activeTab={target.tab} onTabChange={(tab) => navigate({ tab })} />

        <HubRouteContext.Provider value={hub}>
        <HubTargetContext.Provider value={target}>
          <main id="main" tabIndex={-1} className="rv-ix min-h-[100svh] flex-1 focus:outline-none">
            {/* Tab changes are transitions (hashRoute), so the old tab stays until the new one is ready; it then
                cross-fades in (.rv-view-in). The fallback only shows on a cold first load, after ~150 ms. */}
            <TabBoundary key={target.tab}><Suspense fallback={<TabFallback />}>
              {view}
            </Suspense></TabBoundary>
          </main>
        </HubTargetContext.Provider>
        </HubRouteContext.Provider>

        <PullToSearch />

        <SwipeNav />
        <BottomNav activeTab={target.tab} onTabChange={goTab} onRoute={navigate} />
        <AddToHomeScreen />
        <LazyHost load={loadCeremony} wake={CEREMONY_WAKE} />
        <TributeHost />
        <ClubSeasonHost />
        <RivalryHost onTimeline={() => navigate({ tab: 'timeline' })} />
        <LazyHost load={loadQuickSearch} settle={2500} wake={QUICK_SEARCH_WAKE} wakeKey={quickSearchKey} pending={<SearchPending />} />
        <LazyHost load={loadPeekLayer} wake={PEEK_WAKE} />
        <SpriteNameToast />
        <ScreensaverHost />
        <LazyHost load={loadUnlockToasts} />
        <LazyHost load={loadLegendExchange} />
        <footer className="mt-12 border-t border-line/70 bg-night">
          <div className="h-1 turf-stripes" aria-hidden="true" />
          <div className="container py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-sm text-muted-foreground">
            <p className="font-display text-lg font-bold italic uppercase tracking-tight text-chalk">
              Retro <span className="text-gold">Vault</span>
            </p>
            <p className="text-xs text-center sm:text-right max-w-md">
              Fan-made league hub for Retro Bowl. Team names and logos belong to their respective owners; this site is not affiliated with
              or endorsed by any league or team.
            </p>
          </div>
        </footer>
      </div>
    </>
  );
};

const Index = () => {
  return (
    <LeagueProvider>
      <IndexContent />
    </LeagueProvider>
  );
};

export default Index;
