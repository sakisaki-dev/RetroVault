import type { Player } from '@/types/player';
import {
  matchPlayerByName,
  type HotTake,
  type StoryArticle,
  type StoryKind,
  type TributeIndexEntry,
} from '@/utils/leagueContent';
import { KIND_ACCENT as STORY_ACCENT, KIND_LABEL as STORY_LABEL } from '@/components/news/SeasonStory';
import { bannerTeamOf } from '@/utils/playerExtras';
import { keyOfPlayer } from '@/utils/playerSearch';

/**
 * The Timeline's feed, in the NFL News page's shape: one list of items of three kinds (Season Story articles, Hot Takes
 * and Player Tributes), each carrying only text that is already in the data (the AI lanes' JSON). Nothing here writes
 * words; it maps fields to a common shape so the page can filter by pane, club and player the way NewsTab does.
 */
export type FeedKind = StoryKind | 'take' | 'tribute';

export const FEED_LABEL: Record<FeedKind, string> = { ...STORY_LABEL, take: 'Hot take', tribute: 'Tribute' };
export const FEED_ACCENT: Record<FeedKind, string> = { ...STORY_ACCENT, take: '#ff7a3d', tribute: '#f472b6' };

export interface FeedItem {
  id: string;
  kind: FeedKind;
  headline: string;
  dek: string;
  /** Player names as the lanes wrote them */
  players: string[];
  teams: string[];
  article?: StoryArticle;
  take?: HotTake;
  /** 1-based place of a take in its season's column */
  takeNo?: number;
  tribute?: TributeIndexEntry;
}

export const storyItem = (a: StoryArticle): FeedItem => ({ id: a.id, kind: a.kind, headline: a.headline, dek: a.dek, players: a.players, teams: a.teams, article: a });

export const takeItem = (t: HotTake, no: number): FeedItem => ({ id: t.id, kind: 'take', headline: t.headline, dek: t.dek, players: t.players, teams: t.teams, take: t, takeNo: no });

/** A tribute's player and his best-known club come from the league data (the index carries the key, name and deck) */
export const tributeItem = (e: TributeIndexEntry, players: Player[]): FeedItem => {
  const p = matchPlayerByName(e.name, players);
  const club = p ? bannerTeamOf(p) : '';
  return { id: `tribute:${e.key}`, kind: 'tribute', headline: e.name, dek: e.deck, players: [e.name], teams: club ? [club] : [], tribute: e };
};

/** Players the items name, most-named first (a player counts once per item); resolved to league cards */
export const trendingOf = (items: FeedItem[], players: Player[], min = 2, cap = 8) => {
  const c = new Map<string, { p: Player; n: number }>();
  items.forEach((it) =>
    [...new Set(it.players)].slice(0, 3).forEach((name) => {
      const p = matchPlayerByName(name, players);
      if (!p || p.isRealLegend) return;
      const k = keyOfPlayer(p);
      const e = c.get(k);
      if (e) e.n += 1;
      else c.set(k, { p, n: 1 });
    }),
  );
  const all = [...c.values()].sort((a, b) => b.n - a.n || b.p.careerLegacy - a.p.careerLegacy);
  const hot = all.filter((e) => e.n >= min);
  // a season with few repeats still gets a strip: top up with the single mentions
  return (hot.length >= 4 ? hot : [...hot, ...all.filter((e) => e.n < min)].slice(0, Math.max(hot.length, 6))).slice(0, cap);
};

export const namesPlayer = (it: FeedItem, who: string, players: Player[]) =>
  it.players.some((n) => {
    const p = matchPlayerByName(n, players);
    return !!p && keyOfPlayer(p) === who;
  });
