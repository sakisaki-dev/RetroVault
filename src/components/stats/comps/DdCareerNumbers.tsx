import type { CSSProperties } from 'react';
import type { Player } from '@/types/player';
import { Reveal, stag } from '@/components/motion/Reveal';
import TeamLogo from '@/components/brand/TeamLogo';
import { headlineStats } from '@/components/player/statLines';
import CountUp from '@/components/brand/CountUp';
import { getTeamColors } from '@/utils/teamColors';
import { bannerTeamOf } from '@/utils/playerExtras';

/**
 * Career numbers (the NFL Deep Dive's plaque, fed by the career totals on file): his position's headline numbers big across
 * the top, the rest (rates, rings, games) smaller in a second row, every row filled evenly. Only what is recorded shows.
 */
const DdCareerNumbers = ({ player }: { player: Player }) => {
  const team = bannerTeamOf(player);
  const colors = getTeamColors(team);
  const head = headlineStats(player).map((s) => ({ key: s.key, label: s.label.replace(/^Career /, ''), value: s.value, d: s.decimals ?? 0 }));
  const tiles = [
    ...head,
    { key: 'rings', label: player.rings === 1 ? 'Ring' : 'Rings', value: player.rings ?? 0, d: 0 },
    // games once (the headline tiles may already carry it)
    ...(head.some((t) => t.key === 'games') ? [] : [{ key: 'games', label: 'Games', value: player.games, d: 0 }]),
  ];
  // Two tiers: his headline numbers (the first three) big across the top; the rest smaller in a second row.
  const n = tiles.length;
  const big = tiles.slice(0, Math.min(3, n));
  const small = tiles.slice(big.length);
  const k = small.length;
  // phone: the small tiles 3 or 2 across, whichever divides them (else 3, the last spanning what's left)
  const mcols = k % 3 === 0 ? 3 : k % 2 === 0 ? 2 : 3;
  const lastSpanM = mcols - ((k - 1) % mcols);
  return (
    <Reveal className="ts" style={{ '--tc': colors ? `hsl(${colors.primary})` : 'hsl(var(--gold))' } as CSSProperties} aria-label="Career numbers">
      <div className="ts__head mo-rise" style={stag(0)}>
        {team && <TeamLogo team={team} size={30} decorative backed />}
        <div className="min-w-0">
          <div className="ts__k">Career</div>
          <div className="ts__s">Totals on file</div>
        </div>
      </div>
      <div className="ts__career">
        <div className="ts__career-big" style={{ '--n': big.length } as CSSProperties}>
          {big.map((t, i) => (
            <div key={t.key} className="ts__tile ts__tile--big mo-rise" style={stag(i + 1)}>
              <span className="ts__tk">{t.label}</span>
              <span className="ts__tv">{t.value == null ? '—' : <CountUp value={t.value} decimals={t.d} />}</span>
            </div>
          ))}
        </div>
        {k > 0 && (
          <div className="ts__career-small" style={{ '--k': k, '--mcols': mcols } as CSSProperties}>
            {small.map((t, i) => (
              <div
                key={t.key}
                className="ts__tile ts__tile--small mo-rise"
                style={{ ...stag(big.length + i + 1), ...(i === k - 1 ? { '--sp-m': lastSpanM } : {}) } as CSSProperties}
              >
                <span className="ts__tk">{t.label}</span>
                <span className="ts__tv">{t.value == null ? '—' : <CountUp value={t.value} decimals={t.d} />}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Reveal>
  );
};

export default DdCareerNumbers;
