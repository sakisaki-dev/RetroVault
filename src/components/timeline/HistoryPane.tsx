import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Flame, GitBranch, Trophy } from 'lucide-react';
import type { Player } from '@/types/player';
import { matchPlayerByName, type ContentSource, type LeagueContent } from '@/utils/leagueContent';
import { peekProps } from '@/components/peek/peekProps';
import { Rubric } from '@/components/news/Rubric';
import { HeadlineList } from '@/components/news/WhatChanged';
import RivalryFilesRow from '@/components/rivalry/RivalryFilesRow';
import SeasonLink from '@/components/season/SeasonLink';
import { eraForYear, type PlacedEra, type TimelineModel } from './timelineModel';
import { HorizontalTrack, VerticalTrack } from './EraTrack';
import EraDetail from './EraDetail';
import Scorebug from './Scorebug';
import FranchiseTitlesTable from './FranchiseTitlesTable';
import CoverageControl from './CoverageControl';
import Storylines from './Storylines';
import { MarkerGlyph, type MarkerKind } from './SuperBowlMarker';

const DETAIL_ID = 'timeline-era-detail';
const MOBILE_DETAIL_ID = 'timeline-era-detail-mobile';

const LEGEND: { kind: MarkerKind; label: string }[] = [
  { kind: 'won', label: 'Won (your team color)' },
  { kind: 'lost', label: 'Lost' },
  { kind: 'out', label: 'Not in it' },
  { kind: 'unknown', label: 'Not captured' },
  { kind: 'pending', label: 'Not yet played' },
];

interface Props {
  content: LeagueContent;
  model: TimelineModel;
  source: ContentSource;
  players: Player[];
  onPlayer: (p: Player) => void;
}

/**
 * The Timeline's History pane: everything the page held before it became a news page (the era track with its scorebug and
 * era detail, the franchise titles, lineages, storylines, the full "what changed" list, the rivalry files and the pointer
 * to the Season page), in the news page's section headers. Its own text is unchanged.
 */
const HistoryPane = ({ content, model, source, players, onPlayer }: Props) => {
  const [selectedEraId, setSelectedEraId] = useState<string | null>(null);
  const [activeYear, setActiveYear] = useState<number | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);

  // Drop a selection that no longer exists after a content upload.
  useEffect(() => {
    if (selectedEraId && !model.eras.some((e) => e.era.id === selectedEraId)) setSelectedEraId(null);
  }, [model, selectedEraId]);

  const lastPlayedYear = [...model.years].reverse().find((s) => s.sb && s.sb.winner)?.year ?? null;
  const shownYear = activeYear ?? lastPlayedYear;
  const shownSlot = shownYear !== null ? model.years.find((s) => s.year === shownYear) ?? null : null;
  const shownEra = shownYear !== null ? eraForYear(model, shownYear) : null;
  const selectEra = useCallback((id: string | null) => setSelectedEraId(id), []);

  // On desktop, bring the detail panel into view when an era opens.
  useEffect(() => {
    if (!selectedEraId || !detailRef.current) return;
    if (window.matchMedia?.('(min-width: 768px)').matches) detailRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [selectedEraId]);

  const { stats } = model;
  const selected = model.eras.find((e) => e.era.id === selectedEraId) ?? null;
  const renderDetail = (placed: PlacedEra, id = DETAIL_ID) => (
    <EraDetail id={id} placed={placed} content={content} model={model} players={players} onPlayerSelect={onPlayer} onClose={() => setSelectedEraId(null)} />
  );
  const tiles = [
    { label: 'Titles', value: stats.titles, sub: `${stats.appearances} appearances`, icon: Trophy },
    { label: 'Super Bowl record', value: `${stats.titles}–${stats.losses}`, sub: `missed ${stats.missed}`, icon: Flame },
    {
      label: 'Longest title streak',
      value: stats.longestTitleStreak.length,
      sub: stats.longestTitleStreak.length ? `Y${stats.longestTitleStreak.start}–${stats.longestTitleStreak.end}` : '—',
      icon: Trophy,
    },
    {
      label: 'Straight appearances',
      value: stats.longestAppearanceStreak.length,
      sub: stats.longestAppearanceStreak.length ? `Y${stats.longestAppearanceStreak.start}–${stats.longestAppearanceStreak.end}, ${stats.longestAppearanceStreak.won}–${stats.longestAppearanceStreak.lost}` : '—',
      icon: GitBranch,
    },
  ];
  const sec = (k: string) => ({ '--k': k }) as CSSProperties;

  return (
    <div className="en-sections tl-history">
      <section className="en-section" aria-labelledby="tl-h-eras" style={sec('#4fb3ff')}>
        <Rubric id="tl-h-eras" kicker={content.season ? `Through season ${content.season}${source === 'uploaded' ? ' · custom coverage' : ''}` : 'League history'} big>
          {content.title ?? 'The Eras'}
        </Rubric>
        <dl className="tl-tiles">
          {tiles.map((t) => (
            <div key={t.label} className="tl-tile">
              <dt>
                <t.icon className="h-3 w-3" aria-hidden /> {t.label}
              </dt>
              <dd className="tl-tile__v">{t.value}</dd>
              <dd className="tl-tile__s">{t.sub}</dd>
            </div>
          ))}
        </dl>
        <div className="tl-card space-y-3">
          <ul className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground" aria-label="Legend">
            {LEGEND.map((l) => (
              <li key={l.kind} className="flex items-center gap-1.5">
                <span className="flex h-3 w-3 items-center justify-center">
                  <MarkerGlyph kind={l.kind} color={l.kind === 'won' ? '264 73% 40%' : null} />
                </span>
                {l.label}
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
            <Scorebug slot={shownSlot} eraName={shownEra?.era.name} season={content.season} />
          </div>
          <div className="hidden md:block">
            <HorizontalTrack model={model} season={content.season} selectedEraId={selectedEraId} activeYear={activeYear} detailId={DETAIL_ID} onSelectEra={selectEra} onActiveYear={setActiveYear} />
          </div>
          <div className="md:hidden">
            <VerticalTrack
              model={model}
              season={content.season}
              selectedEraId={selectedEraId}
              activeYear={activeYear}
              detailId={MOBILE_DETAIL_ID}
              onSelectEra={selectEra}
              onActiveYear={setActiveYear}
              renderDetail={(placed) => renderDetail(placed, MOBILE_DETAIL_ID)}
            />
            {/* Sticky readout so tapped chips always show their result */}
            <div className="sticky bottom-3 z-10 mt-3">
              <div className="rounded-lg bg-background/95 shadow-lg backdrop-blur">
                <Scorebug slot={shownSlot} eraName={shownEra?.era.name} season={content.season} />
              </div>
            </div>
          </div>
        </div>
        {selected && (
          <div ref={detailRef} className="hidden scroll-mt-24 md:block">
            {renderDetail(selected)}
          </div>
        )}
      </section>

      <FranchiseTitlesTable superBowls={content.superBowls} />

      {content.lineages.length > 0 && (
        <section className="en-section" aria-labelledby="tl-h-lineage" style={sec('#b69cff')}>
          <Rubric id="tl-h-lineage" kicker="Handed down" count={content.lineages.length} big>
            Lineages
          </Rubric>
          <div className="grid gap-4 lg:grid-cols-2">
            {content.lineages.map((l) => (
              <div key={l.id} className="tl-card">
                <h4 className="mb-3 text-xs font-bold uppercase tracking-widest text-muted-foreground">{l.label} lineage</h4>
                <ol className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm">
                  {l.chain.map((c, i) => (
                    <li key={i} className="flex items-center gap-1">
                      {i > 0 && (
                        <span aria-hidden className="text-muted-foreground/60">
                          →
                        </span>
                      )}
                      <span className="rounded-md bg-secondary/50 px-2 py-1" {...peekProps(matchPlayerByName(c, players))}>
                        {c}
                      </span>
                    </li>
                  ))}
                </ol>
                {l.note && <p className="mt-3 text-xs text-muted-foreground">{l.note}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      <Storylines storylines={content.storylines} edition={content.edition} players={players} onPlayerSelect={onPlayer} />

      <RivalryFilesRow />

      <HeadlineList headlines={content.headlines ?? []} info={content.headlinesInfo} players={players} onPlayer={onPlayer} />

      <SeasonLink />

      {/* League history is generated from the data on every rebuild (scripts/build_league_content.py). */}
      <footer className="flex justify-end border-t border-border/30 pt-4">
        <CoverageControl source={source} season={content.season} storyCount={content.eras?.length ?? 0} />
      </footer>
    </div>
  );
};

export default HistoryPane;
