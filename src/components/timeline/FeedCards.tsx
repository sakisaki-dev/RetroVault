import { type CSSProperties } from 'react';
import { ChevronRight, Clock, Newspaper } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Player } from '@/types/player';
import type { SeasonStoryIndexEntry } from '@/utils/leagueContent';
import { useReveal } from '@/components/motion/Reveal';
import ArticleArt from '@/components/news/ArticleArt';
import { ClubChips } from '@/components/news/ClubChips';
import TeamPhoto from '@/components/news/TeamPhoto';
import { HeroLogos, PlayerBanners, StoryThumb, mainClubOf, teamVars } from '@/components/news/clubArt';
import { HeatMeter, takeWords } from '@/components/news/HotTakes';
import { BYLINE, StatBadges, StoryItem, heroOf, readTime, type Cell } from '@/components/news/SeasonStory';
import { FEED_ACCENT, FEED_LABEL, type FeedItem } from './feedModel';

/**
 * The Timeline feed's cards and lead, drawn like the NFL News page's (the Season Story's .ss-item / .ss-lead): a Season
 * Story article is the Season Story's own card, a Hot Take and a Player Tribute are the same card in their kind's
 * colour. Every word on them is a field of the item (headline, dek, figures, deck); nothing is written here.
 */

export interface FeedProps {
  players: Player[];
  onPlayer: (p: Player) => void;
  onRead: (it: FeedItem) => void;
  season: string;
  index: SeasonStoryIndexEntry[];
  onOpenStory: (id: string) => void;
}

const KindLabel = ({ kind }: { kind: FeedItem['kind'] }) => (
  <span className="ss-kind en-kind" style={{ '--ss-k': FEED_ACCENT[kind] } as CSSProperties}>{FEED_LABEL[kind]}</span>
);

const clubOfItem = (it: FeedItem, players: Player[]) => it.teams[0] || mainClubOf(it, players);

export const FeedCard = ({ it, i, cell, ...p }: FeedProps & { it: FeedItem; i: number; cell?: Cell }) => {
  const reveal = useReveal<HTMLLIElement>();
  if (it.article)
    return <StoryItem a={it.article} i={i} cell={cell} season={p.season} index={p.index} players={p.players} onPlayer={p.onPlayer} onRead={() => p.onRead(it)} onOpen={p.onOpenStory} />;
  const club = clubOfItem(it, p.players);
  const take = it.take;
  const tribute = it.tribute;
  return (
    <li ref={reveal} className={cn('ss-item mo-auto en-card', cell?.wide && 'en-card--wide')} data-kind={it.kind} style={{ ...teamVars(club), '--k': FEED_ACCENT[it.kind], '--i': Math.min(i, 5), ...cell?.style } as CSSProperties}>
      <button type="button" className="ss-cover" onClick={() => p.onRead(it)} aria-label={`${take ? 'Read the argument' : 'Read'}: ${it.headline}`} />
      <div className="ss-item__head">
        <div className="ss-item__headtext">
          <p className="ss-item__meta">
            <KindLabel kind={it.kind} />
            {take && <HeatMeter heat={take.heat} />}
            {tribute && <span className="ss-item__time">{tribute.chapters.length} chapters</span>}
          </p>
          <h4 className="ss-item__title">{it.headline}</h4>
        </div>
        <ArticleArt
          variant="thumb"
          kind={take ? 'take' : 'feature'}
          heat={take?.heat}
          players={it.players}
          teams={it.teams}
          art={take?.art}
          league={p.players}
          fallback={<StoryThumb kind="feature" teams={it.teams} club={club} />}
        />
      </div>
      {it.dek && <p className="ss-item__dek">{it.dek}</p>}
      {take?.stats[0] && <StatBadges stats={[take.stats[0]]} />}
      {take && it.players.length > 0 && (
        <div className="ss-item__foot">
          <ClubChips names={take.players} teams={take.teams} players={p.players} onPlayer={p.onPlayer} max={2} label="Players in this take" />
        </div>
      )}
      {tribute?.nickname && (
        <div className="ss-item__foot">
          <span className="ss-item__time">“{tribute.nickname}”</span>
        </div>
      )}
    </li>
  );
};

/** The front page's lead: a story's hero (its first figure as the big number), or a take's or tribute's in the same frame */
export const FeedLead = ({ it, players, onPlayer, onRead, champion }: { it: FeedItem; players: Player[]; onPlayer: (p: Player) => void; onRead: (it: FeedItem) => void; champion: { season: string; winner: string } | null }) => {
  const reveal = useReveal<HTMLElement>();
  const a = it.article;
  const take = it.take;
  const tribute = it.tribute;
  const hero = a ? heroOf(a, players) : { teams: [clubOfItem(it, players)].filter(Boolean), mode: 'one' as const };
  const big = a ? a.stats[0] : take?.stats[0];
  const read = a ? readTime(a) : take ? `${Math.max(1, Math.ceil(takeWords(take) / 200))} min read` : '';
  return (
    <article ref={reveal} className="ss-lead mo-auto en-lead" style={{ ...teamVars(hero.teams[0]), '--i': 0 } as CSSProperties}>
      <button type="button" className="ss-cover" onClick={() => onRead(it)} aria-label={`Read: ${it.headline}`} />
      <div className={cn('ss-lead__art', hero.mode !== 'one' && 'ss-lead__art--pair')} title={big?.source ? `Source: ${big.source}` : undefined}>
        <ArticleArt
          variant="hero"
          kind={take ? 'take' : 'lead'}
          heat={take?.heat}
          players={it.players}
          teams={it.teams}
          art={a?.art ?? take?.art}
          league={players}
          className="ss-lead__scene"
          fallback={hero.teams.length ? <HeroLogos teams={hero.teams} mode={hero.mode} /> : null}
        />
        {big && (
          <p className="ss-lead__big">
            <b>{big.value}</b>
            <span>{big.label}</span>
          </p>
        )}
        {tribute && (
          <p className="ss-lead__big">
            <b>{tribute.chapters.length}</b>
            <span>chapters</span>
          </p>
        )}
      </div>
      <div className="ss-lead__text">
        <span className="ss-kind ss-kind--lead en-kind" style={{ '--ss-k': FEED_ACCENT[a ? 'lead' : it.kind] } as CSSProperties}>{a ? 'Top story' : FEED_LABEL[it.kind]}</span>
        <h3 className="ss-lead__title">{it.headline}</h3>
        {it.dek && <p className="ss-lead__dek">{it.dek}</p>}
        {a && <StatBadges stats={a.stats.slice(1, 3)} />}
        <PlayerBanners names={it.players} players={players} onPlayer={onPlayer} max={3} className="nz-banners--lead" />
        {a && champion && <TeamPhoto season={champion.season} winner={champion.winner} players={players} featured={a.players} />}
        <p className="ss-byline">
          <Newspaper className="h-3.5 w-3.5" aria-hidden="true" /> {take ? `Opinion · ${BYLINE}` : tribute ? 'Player tribute' : BYLINE}
          {read && (
            <>
              <span aria-hidden="true">·</span>
              <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {read}
            </>
          )}
          <span className="ss-read" aria-hidden="true">
            {take ? 'Read the argument' : tribute ? 'Open the tribute' : 'Read the story'} <ChevronRight className="h-4 w-4" />
          </span>
        </p>
      </div>
    </article>
  );
};
