import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Award, BookOpen, CalendarRange, Flame, FileText, Newspaper, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Player } from '@/types/player';
import { storyEntryOf, useHotTakes, useSeasonStory, type ContentSource, type Headline, type LeagueContent } from '@/utils/leagueContent';
import { useTabRest } from '@/hooks/useDeferredStage';
import { useSwipeTabs } from '@/hooks/useSwipeTabs';
import { useSlideDir } from '@/hooks/useSlideDir';
import { useSectionRequest } from '@/utils/sectionLink';
import { useSwapFade } from '@/utils/motion';
import { PageTabBar, PageTabs, type PageTab } from '@/components/nav/PageTabs';
import { peekProps } from '@/components/peek/peekProps';
import TeamLogo from '@/components/brand/TeamLogo';
import GameSprite from '@/components/GameSprite';
import PixelLoader from '@/components/ui/PixelLoader';
import RewindRings from '@/components/rewind/RewindRings';
import { openTribute } from '@/components/tribute/openTribute';
import { DidYouKnowDeck } from '@/components/news/DidYouKnow';
import { FillGrid } from '@/components/news/FillGrid';
import { Rubric } from '@/components/news/Rubric';
import { TakeReader, useOpenTake } from '@/components/news/HotTakes';
import { BYLINE, GROUPS, Reader, heroOf, useStoryOpenRequests } from '@/components/news/SeasonStory';
import { firstClubIn, teamVars } from '@/components/news/clubArt';
import { matchPlayerByName } from '@/utils/leagueContent';
import { bannerTeamOf } from '@/utils/playerExtras';
import { getTeamTextColor } from '@/utils/teamColors';
import { keyOfPlayer } from '@/utils/playerSearch';
import { FEED_ACCENT, namesPlayer, storyItem, takeItem, trendingOf, tributeItem, type FeedItem, type FeedKind } from './feedModel';
import { FeedCard, FeedLead } from './FeedCards';
import HistoryPane from './HistoryPane';
import type { TimelineModel } from './timelineModel';
import '@/components/news/news-art.css';
import '@/components/news/story.css';
import '@/components/news/takes.css';
import '@/components/news/newsFeed.css';
import './timelineNews.css';

/**
 * The Timeline as a news page, the NFL edition's News page (NewsTab.tsx) with Retro Bowl's content: sticky even page tabs
 * (All, Stories, Hot takes, Tributes, History), the Season Rewind rings above the front, The Wire (the generated
 * headlines), the lead with its art, Top stories in a side column, labelled sections by kind, Quick hits, club logo chips
 * and a Trending strip of players that each filter the feed, and the story reader. Seasons switch in the masthead.
 * All text is the lanes' own (stories.json, hot_takes.json, tributes.json) or the generated headlines.
 */

type Pane = 'all' | 'stories' | 'takes' | 'tributes' | 'history';
const PANES: PageTab<Pane>[] = [
  { value: 'all', label: 'All', Icon: Newspaper },
  { value: 'stories', label: 'Stories', Icon: FileText },
  { value: 'takes', label: 'Hot takes', short: 'Takes', Icon: Flame },
  { value: 'tributes', label: 'Tributes', Icon: Award },
  { value: 'history', label: 'History', Icon: CalendarRange },
];

/** The Timeline filter lives in the hash (#timeline?ts=takes&tc=Eagles), written in place, so a reload restores it */
const hashRead = (): { ts: string; tc: string } => {
  const h = window.location.hash;
  if (!/^#\/?timeline$/i.test(h.split('?')[0])) return { ts: '', tc: '' };
  const q = new URLSearchParams(h.split('?')[1] ?? '');
  return { ts: q.get('ts') ?? '', tc: q.get('tc') ?? '' };
};
const hashWrite = (ts: string, tc: string) => {
  const h = window.location.hash;
  const [path, query] = h.split('?');
  if (!/^#\/?timeline$/i.test(path)) return;
  const q = new URLSearchParams(query ?? '');
  if (ts && ts !== 'all') q.set('ts', ts);
  else q.delete('ts');
  if (tc && tc !== 'all') q.set('tc', tc);
  else q.delete('tc');
  const s = q.toString();
  const next = `${path}${s ? `?${s}` : ''}`;
  if (next !== h) window.history.replaceState(window.history.state, '', next);
};

/** The sections of the feed, in reading order: the Season Story's groups, then takes and tributes */
const SECTION_DEFS: { id: string; label: string; kinds: FeedKind[]; kicker?: string }[] = [
  ...GROUPS,
  { id: 'takes', label: 'Hot takes', kinds: ['take'], kicker: 'Opinion' },
  { id: 'tributes', label: 'Player tributes', kinds: ['tribute'], kicker: 'Careers' },
];
const TOP_LABEL: Record<Pane, string> = { all: 'Top stories', stories: 'Top stories', takes: 'Top takes', tributes: 'Top tributes', history: '' };

interface Props {
  content: LeagueContent;
  model: TimelineModel;
  source: ContentSource;
  players: Player[];
  onPlayer: (p: Player) => void;
  /** The shared season ("Y98") */
  season: string | null;
  onSeason: (season: string) => void;
}

const TimelineNewsPage = ({ content, model, source, players, onPlayer, season, onSeason }: Props) => {
  const index = useMemo(() => content.seasonStoryIndex ?? [], [content]);
  const seasons = useMemo(() => [...index].reverse(), [index]);
  const entry = seasons.find((s) => s.season === season) ?? seasons[0];
  const { story, loading: storyLoading } = useSeasonStory(entry);
  const { seasons: takeSeasons, loading: takesLoading } = useHotTakes();
  const below = useTabRest();

  const [pane, setPane] = useState<Pane>(() => (PANES.some((x) => x.value === hashRead().ts) ? (hashRead().ts as Pane) : 'all'));
  useSectionRequest('timeline', (v) => {
    if (PANES.some((x) => x.value === v)) setPane(v as Pane);
  });
  const [team, setTeam] = useState<string>(() => hashRead().tc || 'all');
  const [who, setWho] = useState<string | null>(null);
  const [openSec, setOpenSec] = useState<Set<string>>(() => new Set());
  useEffect(() => hashWrite(pane, team), [pane, team]);

  // the readers: a story (this page owns it, like the Season Story desk did), a take, and a tribute (its own host)
  const [storyId, setStoryId] = useState<string | null>(null);
  const [takeId, setTakeId] = useOpenTake();
  const openStory = useCallback(
    (id: string) => {
      const hit = storyEntryOf(index, id);
      if (!hit) return;
      onSeason(hit.season);
      setStoryId(id);
    },
    [index, onSeason],
  );
  useStoryOpenRequests(openStory);
  const openArticleRow = storyId && story ? story.articles.find((x) => x.id === storyId) : undefined;
  const openStoryNow = story && openArticleRow ? { story, article: openArticleRow } : null;

  const takesExact = takeSeasons.find((s) => s.season === entry?.season);
  const takesShown = pane === 'takes' ? takesExact ?? takeSeasons[0] : takesExact;

  // ---- the feed ----
  const leadArticle = story?.articles.find((a) => a.kind === 'lead');
  const hitsArticle = story?.articles.find((a) => a.kind === 'quickhits');
  const storyItems = useMemo(() => (story?.articles ?? []).filter((a) => a !== hitsArticle).map(storyItem), [story, hitsArticle]);
  const takeItems = useMemo(() => (takesShown?.takes ?? []).map((t, i) => takeItem(t, i + 1)), [takesShown]);
  const tributeItems = useMemo(() => (content.tributeIndex ?? []).map((e) => tributeItem(e, players)), [content, players]);
  const inPane = useMemo(() => {
    const byHeat = [...takeItems].sort((a, b) => (b.take?.heat ?? 0) - (a.take?.heat ?? 0));
    if (pane === 'stories') return storyItems;
    if (pane === 'takes') return byHeat;
    if (pane === 'tributes') return tributeItems;
    return [...storyItems, ...takeItems, ...tributeItems];
  }, [pane, storyItems, takeItems, tributeItems]);
  const scoped = useMemo(() => (team === 'all' ? inPane : inPane.filter((i) => i.teams.includes(team))), [inPane, team]);
  const shown = useMemo(() => (who ? scoped.filter((i) => namesPlayer(i, who, players)) : scoped), [scoped, who, players]);

  const trending = useMemo(() => trendingOf(scoped, players), [scoped, players]);
  useEffect(() => {
    if (who && !trending.some((e) => keyOfPlayer(e.p) === who)) setWho(null);
  }, [who, trending]);
  const teamCount = useMemo(() => {
    const c = new Map<string, number>();
    inPane.forEach((i) => [...new Set(i.teams)].forEach((t) => c.set(t, (c.get(t) ?? 0) + 1)));
    return c;
  }, [inPane]);
  const teams = useMemo(() => {
    const l = [...teamCount.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
    return team !== 'all' && !l.includes(team) ? [...l, team] : l;
  }, [teamCount, team]);

  // the lead: the season's lead story when it is in view, else the first item (the hottest take, the first tribute)
  const lead = shown.find((i) => i.article === leadArticle && !!leadArticle) ?? shown[0];
  const rest = shown.filter((i) => i !== lead);
  const top = rest.slice(0, 3);
  const more = rest.slice(3);
  const groups = useMemo(() => {
    const all = SECTION_DEFS.map((g) => ({ ...g, items: more.filter((i) => g.kinds.includes(i.kind)) })).filter((g) => g.items.length);
    // a lone story reads thin on its own: lone story kinds share one "More stories" section (as the Season Story did)
    const isStory = (g: (typeof all)[number]) => g.id !== 'takes' && g.id !== 'tributes';
    const lone = all.filter((g) => isStory(g) && g.items.length < 2);
    const kept = all.filter((g) => !isStory(g) || g.items.length >= 2);
    const loneItems = lone.flatMap((g) => g.items);
    if (!loneItems.length) return kept;
    const merged = { id: 'other', label: kept.some(isStory) ? 'More stories' : 'Stories', kinds: [] as FeedKind[], kicker: undefined as string | undefined, items: loneItems };
    const at = kept.findIndex((g) => !isStory(g));
    return at < 0 ? [...kept, merged] : [...kept.slice(0, at), merged, ...kept.slice(at)];
  }, [more]);

  const hitLines = useMemo(() => {
    if (!hitsArticle || pane === 'takes' || pane === 'tributes' || who) return [];
    return hitsArticle.body.filter((l) => team === 'all' || firstClubIn(l) === team);
  }, [hitsArticle, pane, team, who]);

  // the Wire: the generated headlines, following the club and player filters
  const wire = useMemo(() => {
    if (pane === 'takes' || pane === 'tributes' || pane === 'history') return [];
    const hs = content.headlines ?? [];
    return hs
      .map((h) => {
        const p = h.players[0] ? matchPlayerByName(h.players[0], players) : undefined;
        return { h, p, club: h.teams[0] ?? (p ? bannerTeamOf(p) : '') };
      })
      .filter(({ h, club }) => (team === 'all' || h.teams.includes(team) || club === team) && (!who || h.players.some((n) => { const p = matchPlayerByName(n, players); return !!p && keyOfPlayer(p) === who; })))
      .slice(0, 8);
  }, [content.headlines, pane, team, who, players]);

  const read = (it: FeedItem) => {
    if (it.article) openStory(it.article.id);
    else if (it.take) setTakeId(it.take.id);
    else if (it.tribute) openTribute(it.tribute.key);
  };

  const swipeRef = useRef<HTMLDivElement>(null);
  useSwipeTabs({ ref: swipeRef, values: PANES.map((s) => s.value), value: pane, onChange: (v) => setPane(v as Pane) });
  const paneDir = useSlideDir(PANES.findIndex((s) => s.value === pane));
  const frontKey = `${pane}-${team}-${who ?? ''}-${entry?.season ?? ''}`;
  const dirRef = useRef({ key: frontKey, pane, dir: 0 as -1 | 0 | 1 });
  if (dirRef.current.key !== frontKey) dirRef.current = { key: frontKey, pane, dir: dirRef.current.pane !== pane ? paneDir : 0 };
  const fadeWire = useSwapFade<HTMLElement>(frontKey);
  const fadeFilters = useSwapFade<HTMLDivElement>(pane);

  const champion = useMemo(() => {
    if (!leadArticle || !story) return null;
    const hero = heroOf(leadArticle, players);
    const w = hero.mode === 'vs' ? content.superBowls.find((sb) => `Y${sb.year}` === story.season)?.winner : null;
    return w ? { season: story.season, winner: w } : null;
  }, [leadArticle, story, players, content.superBowls]);

  const itemProps = { players, onPlayer, onRead: read, season: entry?.season ?? '', index, onOpenStory: openStory };
  const paneLabel = PANES.find((x) => x.value === pane)!.label;
  const loading = pane === 'takes' ? takesLoading : pane === 'tributes' ? false : storyLoading || (pane === 'all' && takesLoading && !story);
  const feedPane = pane !== 'history';
  const takesNote = pane === 'takes' && takesShown && !takesExact && entry ? `No hot takes for ${entry.season} yet. Showing ${takesShown.season}.` : null;

  return (
    <div ref={swipeRef}>
      <PageTabBar>
        <PageTabs<Pane> label="Timeline sections" value={pane} onChange={setPane} tabs={PANES} />
      </PageTabBar>
      <section id="season-story" className="ss en container py-6 sm:py-8" data-no-mo="" aria-labelledby="ss-title" aria-busy={loading || undefined}>
        <header className="ss-mast">
          <div className="ss-mast__text">
            <p className="ss-mast__kicker">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" /> Timeline · {BYLINE}
            </p>
            <h2 id="ss-title" className="ss-mast__title">
              {entry ? `The ${entry.season} Season` : 'The Timeline'}
            </h2>
            {(takesNote ?? story?.tagline ?? entry?.tagline) && <p className="ss-mast__tagline">{takesNote ?? story?.tagline ?? entry?.tagline}</p>}
          </div>
          {seasons.length > 0 && (
            <div className="ss-seasons" role="group" aria-label="Season">
              {seasons.map((s) => (
                <button key={s.season} type="button" className="ss-season" aria-pressed={s.season === entry?.season} onClick={() => onSeason(s.season)}>
                  {s.season}
                </button>
              ))}
            </div>
          )}
        </header>

        {pane === 'all' && !!content.seasonRewindIndex?.length && <RewindRings index={content.seasonRewindIndex} players={players} />}

        {wire.length > 0 && (
          <section ref={fadeWire} className="en-wire" aria-label="The Wire">
            <h3 className="en-wire__h">The Wire</h3>
            {/* the list runs twice so the ticker loops without a gap; the copy is hidden from screen readers and taps */}
            <ul className="en-wire__list">
              {[...wire, ...wire].map(({ h, p, club }, i) => (
                <WireItem key={`${h.text}-${i}`} h={h} p={p} club={club} dup={i >= wire.length} onPlayer={onPlayer} />
              ))}
            </ul>
          </section>
        )}

        {pane === 'history' && <HistoryPane content={content} model={model} source={source} players={players} onPlayer={onPlayer} />}

        {feedPane && loading && !inPane.length && <PixelLoader label="Press" what={pane === 'takes' ? 'the hot takes' : `the ${entry?.season ?? ''} stories`} minHeight={360} />}

        {feedPane && (!loading || inPane.length > 0) && (
          <div className={cn('ss-front', top.length === 0 && 'ss-front--solo')} data-view-dir={dirRef.current.dir || undefined} key={frontKey}>
            {lead && <FeedLead it={lead} players={players} onPlayer={onPlayer} onRead={read} champion={lead.article === leadArticle ? champion : null} />}

            {!shown.length && (
              <div className="en-main">
                <div className="en-empty" role="status">
                  <p className="en-empty__t">
                    {team !== 'all' && <TeamLogo team={team} size={22} decorative />}
                    Nothing {pane === 'all' ? '' : `in ${paneLabel} `}
                    {team !== 'all' ? `for the ${team} ` : ''}right now.
                  </p>
                  <div className="en-state__row">
                    {team !== 'all' && <button type="button" className="en-sec-more" onClick={() => { setTeam('all'); setWho(null); }}>All teams</button>}
                    {pane !== 'all' && <button type="button" className="en-sec-more" onClick={() => setPane('all')}>All sections</button>}
                  </div>
                </div>
              </div>
            )}

            {below && (
              <>
                <div ref={fadeFilters} className="en-filters">
                  {teams.length > 0 && (
                    <div role="group" aria-label="Team" className="en-teams">
                      <button type="button" aria-pressed={team === 'all'} onClick={() => setTeam('all')} className="en-team en-team--all">
                        All teams
                      </button>
                      {teams.map((t) => (
                        <button key={t} type="button" aria-pressed={team === t} aria-label={`${t}, ${teamCount.get(t) ?? 0} stories`} title={`${t} · ${teamCount.get(t) ?? 0}`} style={teamVars(t)} onClick={() => setTeam(t)} className="en-team">
                          <TeamLogo team={t} size={22} decorative />
                          <i className="en-team__n" aria-hidden>
                            {teamCount.get(t) ?? 0}
                          </i>
                        </button>
                      ))}
                    </div>
                  )}

                  {trending.length > 0 && (
                    <section className="en-trend" aria-label="Trending players">
                      <h3 className="en-trend__h">Trending</h3>
                      <ul className="en-trend__list">
                        {trending.map(({ p, n }, i) => {
                          const club = bannerTeamOf(p);
                          return (
                            <li key={keyOfPlayer(p)} className="mo-pop" style={{ ...teamVars(club), '--i': i, '--ink': getTeamTextColor(club) ?? 'var(--tc)' } as CSSProperties}>
                              <button
                                type="button"
                                className="en-trend__btn"
                                {...peekProps(p)}
                                aria-pressed={who === keyOfPlayer(p)}
                                onClick={() => setWho((w) => (w === keyOfPlayer(p) ? null : keyOfPlayer(p)))}
                                aria-label={`${p.name}, in ${n} ${n === 1 ? 'story' : 'stories'}. Show only his stories`}
                              >
                                <span className="en-trend__sprite" aria-hidden>
                                  <TeamLogo team={club} size={26} decorative backed className="en-trend__logo" />
                                  <GameSprite player={p} team={club} kind="bust" size="m" />
                                </span>
                                <span className="en-trend__name">{p.name}</span>
                                <span className="en-trend__n">
                                  {n} {n === 1 ? 'story' : 'stories'}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  )}
                </div>

                {(top.length > 0 || (story?.didYouKnow.length ?? 0) > 0) && (
                  <aside className="ss-side">
                    <div className="ss-side__in">
                      {top.length > 0 && (
                        <section className="ss-top en-mod" aria-labelledby="ss-top-title">
                          <Rubric id="ss-top-title" kicker="Front page" count={top.length}>
                            {TOP_LABEL[pane]}
                          </Rubric>
                          <FillGrid items={top} minW={230} max={3} gap={12} className="en-cards en-cards--top" render={(it, i, cell) => <FeedCard key={`${it.kind}-${it.id}`} it={it} i={i + 1} cell={cell} {...itemProps} />} />
                        </section>
                      )}
                      {(pane === 'all' || pane === 'stories') && story && story.didYouKnow.length > 0 && !who && team === 'all' && (
                        <div className="ss-dyk en-mod">
                          <DidYouKnowDeck key={story.season} facts={story.didYouKnow} season={story.season} players={players} onPlayer={onPlayer} />
                        </div>
                      )}
                    </div>
                  </aside>
                )}

                {groups.length > 0 && (
                  <div className="ss-more en-sections">
                    {groups.map((g, gi) => (
                      <section key={g.id} className="en-section" aria-labelledby={`en-sec-${g.id}`} style={{ ...(team !== 'all' ? teamVars(team) : {}), '--k': FEED_ACCENT[g.kinds[0] ?? 'feature'] } as CSSProperties}>
                        <Rubric id={`en-sec-${g.id}`} kicker={team !== 'all' ? team : g.kicker ?? `Section ${String(gi + 1).padStart(2, '0')}`} count={g.items.length} club={team !== 'all' ? team : undefined} big>
                          {g.label}
                        </Rubric>
                        <FillGrid
                          items={openSec.has(g.id) ? g.items : g.items.slice(0, 3)}
                          minW={270}
                          max={3}
                          gap={14}
                          className="en-cards"
                          render={(it, i, cell) => <FeedCard key={`${it.kind}-${it.id}`} it={it} i={i + 4} cell={cell} {...itemProps} />}
                        />
                        {g.items.length > 3 && (
                          <button
                            type="button"
                            className="en-sec-more"
                            aria-expanded={openSec.has(g.id)}
                            onClick={() =>
                              setOpenSec((s) => {
                                const n = new Set(s);
                                if (n.has(g.id)) n.delete(g.id);
                                else n.add(g.id);
                                return n;
                              })
                            }
                          >
                            {openSec.has(g.id) ? `Show fewer ${g.label.toLowerCase()}` : `+ ${g.items.length - 3} more ${g.label.toLowerCase()}`}
                          </button>
                        )}
                      </section>
                    ))}
                  </div>
                )}

                {hitLines.length > 0 && (
                  <section className="ss-hits en-section" aria-labelledby="ss-hits-title" style={{ '--k': 'var(--ss-gold)' } as CSSProperties}>
                    <Rubric id="ss-hits-title" kicker="In brief" count={hitLines.length} icon={<Zap className="h-4 w-4" aria-hidden="true" />} big>
                      Quick hits
                    </Rubric>
                    <FillGrid
                      as="ol"
                      items={hitLines}
                      minW={300}
                      max={2}
                      gap={10}
                      className="en-hits"
                      render={(line, i, cell) => {
                        const c = firstClubIn(line);
                        return (
                          <li key={line} className="ss-hit en-hit" style={{ ...teamVars(c), ...cell.style }}>
                            <span className="ss-hit__n" aria-hidden="true">
                              {String(i + 1).padStart(2, '0')}
                            </span>
                            {c && <TeamLogo team={c} size={20} decorative className="ss-hit__logo" />}
                            <span>{line}</span>
                          </li>
                        );
                      }}
                    />
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </section>

      <Reader open={openStoryNow} index={index} players={players} onPlayer={onPlayer} onOpen={openStory} onClose={() => setStoryId(null)} />
      <TakeReader openId={takeId} seasons={takeSeasons} players={players} onPlayer={onPlayer} onOpen={setTakeId} onClose={() => setTakeId(null)} />
    </div>
  );
};

const WireItem = ({ h, p, club, dup, onPlayer }: { h: Headline; p?: Player; club: string; dup: boolean; onPlayer: (p: Player) => void }) => (
  <li style={teamVars(club)} aria-hidden={dup || undefined} className={dup ? 'en-wire__dup' : undefined}>
    {p ? (
      <button type="button" onClick={() => onPlayer(p)} tabIndex={dup ? -1 : undefined} {...peekProps(p)}>
        {club && <TeamLogo team={club} size={16} decorative />}
        <span>{h.text}</span>
      </button>
    ) : (
      <span className="en-wire__plain">
        {club && <TeamLogo team={club} size={16} decorative />}
        <span>{h.text}</span>
      </span>
    )}
  </li>
);

export default TimelineNewsPage;
