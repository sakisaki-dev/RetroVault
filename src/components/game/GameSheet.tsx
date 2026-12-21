import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { ClubStrip, LedBoard, ScoreTile, SectionHeader, StadiumHeader, clubVars } from '@/components/arcade';
import { findNFLTeam } from '@/utils/nflTeams';
import { useSchedule, type ScheduleSeason } from '@/utils/schedule';
import { openTeamPage } from '@/utils/teamSearch';
import './game.css';

/**
 * The single-game view (the NFL site's game page, on the data this edition keeps: the weekly league scores). One
 * game opens as a sheet from any score tile: the home club's stadium with the score on an LED board, both clubs'
 * records going in and where they finished, and the rest of the week as score tiles. Every figure is read from the
 * season's game list and table; there are no box scores in this edition's data.
 */
const EVENT = 'rv:open-game';
/** A game's id: season, week, away and home abbreviations (`Y98_5_NE_BUF`) */
export const openGame = (id: string) => window.dispatchEvent(new CustomEvent(EVENT, { detail: id }));

const parse = (id: string) => {
  const [season, week, away, home] = id.split('_');
  return { season, week: Number(week), away, home };
};
const rec = (w: number, l: number, t: number) => `${w}-${l}${t ? `-${t}` : ''}`;

/** A club's record over the season's games before `week` */
const recordBefore = (s: ScheduleSeason, abbr: string, week: number) => {
  let w = 0, l = 0, t = 0;
  for (const g of s.games ?? []) {
    if (g.week >= week || (g.away !== abbr && g.home !== abbr)) continue;
    const mine = g.away === abbr ? g.awayScore : g.homeScore;
    const theirs = g.away === abbr ? g.homeScore : g.awayScore;
    if (mine > theirs) w++;
    else if (mine < theirs) l++;
    else t++;
  }
  return rec(w, l, t);
};

const GameBody = ({ s, week, away, home, onOpen }: { s: ScheduleSeason; week: number; away: string; home: string; onOpen: (id: string) => void }) => {
  const g = (s.games ?? []).find((x) => x.week === week && x.away === away && x.home === home);
  const rowA = s.table.find((r) => r.abbr === away);
  const rowH = s.table.find((r) => r.abbr === home);
  const more = (s.games ?? []).filter((x) => x.week === week && x !== g);
  const meets = (s.games ?? []).filter((x) => x !== g && ((x.away === away && x.home === home) || (x.away === home && x.home === away)));
  if (!g || !rowA || !rowH) return <p className="p-6 text-sm text-muted-foreground">That game is not in this season's scores.</p>;
  const nameA = rowA.team;
  const nameH = rowH.team;
  const win = g.awayScore === g.homeScore ? null : g.awayScore > g.homeScore ? 0 : 1;
  const tone = (n: string) => clubVars(n) as CSSProperties;
  const club = (n: string, r: typeof rowA, abbr: string, pts: number, w: boolean | null) => (
    <div className="gm-club" style={tone(n)}>
      <ClubStrip club={n} size="sm" onClick={() => openTeamPage(n)} ariaLabel={`${n}: open the team`} />
      <dl>
        <div><dt>Going in</dt><dd>{recordBefore(s, abbr, week)}</dd></div>
        <div><dt>Finished</dt><dd>{r.record}</dd></div>
        <div><dt>Power</dt><dd>#{r.power}</dd></div>
        <div><dt>Points</dt><dd>{pts}{w === null ? '' : w ? ' W' : ' L'}</dd></div>
      </dl>
    </div>
  );
  return (
    <div className="gm space-y-4 pb-6">
      <StadiumHeader
        club={nameH}
        size="m"
        arrive
        height={190}
        kicker={`${s.season} · Week ${week}`}
        title={`${nameA} at ${nameH}`}
        right={<LedBoard label={win === null ? 'Final · tie' : 'Final'} value={`${g.awayScore}-${g.homeScore}`} sub={`${g.awayScore + g.homeScore} combined · by ${Math.abs(g.awayScore - g.homeScore)}`} dot={3} />}
      />
      <div className="gm-clubs">
        {club(nameA, rowA, away, g.awayScore, win === null ? null : win === 0)}
        {club(nameH, rowH, home, g.homeScore, win === null ? null : win === 1)}
      </div>
      {meets.length > 0 && (
        <section className="space-y-2">
          <SectionHeader as="h3" title="Same clubs, same season" />
          <ul className="gm-more">
            {meets.map((x) => (
              <li key={`${x.week}`}>
                <ScoreTile away={{ club: x.away, score: x.awayScore }} home={{ club: x.home, score: x.homeScore }} footer={`WEEK ${x.week} · FINAL`} onClick={() => onOpen(`${s.season}_${x.week}_${x.away}_${x.home}`)} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {more.length > 0 && (
        <section className="space-y-2">
          <SectionHeader as="h3" title={`More from week ${week}`} kicker="Around the league" />
          <ul className="gm-more">
            {more.map((x) => (
              <li key={`${x.away}-${x.home}`}>
                <ScoreTile away={{ club: x.away, score: x.awayScore }} home={{ club: x.home, score: x.homeScore }} onClick={() => onOpen(`${s.season}_${x.week}_${x.away}_${x.home}`)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

/** Hosts the sheet; mounted once on the Season page. */
const GameSheet = () => {
  const [id, setId] = useState<string | null>(null);
  const schedule = useSchedule();
  useEffect(() => {
    const on = (e: Event) => setId((e as CustomEvent<string>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  const ref = useMemo(() => (id ? parse(id) : null), [id]);
  const season = ref && schedule ? schedule.seasons[ref.season] : undefined;
  const label = ref && season ? `${findNFLTeam(ref.away)?.name ?? ref.away} at ${findNFLTeam(ref.home)?.name ?? ref.home}, week ${ref.week}` : 'Game';
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && setId(null)}>
      <SheetContent side="right" data-peek-ok className="w-full overflow-y-auto overflow-x-hidden border-l border-line p-0 sm:max-w-3xl">
        <SheetTitle className="sr-only">{label}</SheetTitle>
        <SheetDescription className="sr-only">Score, records and the rest of the week</SheetDescription>
        <div className="p-3 pt-10 sm:p-4 sm:pt-12">
          {ref && season && <GameBody s={season} week={ref.week} away={ref.away} home={ref.home} onOpen={setId} />}
        </div>
      </SheetContent>
    </Sheet>
  );
};

export default GameSheet;
