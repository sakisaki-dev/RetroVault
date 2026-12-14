import { memo, type CSSProperties } from 'react';

/**
 * The championship cup as pixel art (owner, 2026-11-18, concept A "soft 16-bit"; the trophy cabinet and the
 * screensaver's trophy room): the cabinet cup redrawn on an 18 × 28
 * grid in its exact colours, the five silver stops left to right, the star, the plinth and a club-colour band, with a
 * pixel sparkle that blinks on the rim now and then
 */
export const PIXEL_CUP = [
  "....DDDDDDDDDD....",
  ".D.DMwWWmmLLLDD.D.",
  "DmDDMwWWmmLLLDDDmD",
  "DmDDMWWWmmLLLDDDmD",
  "DmDDMWWWmsLLLDDDmD",
  "DmDDMWWWsssLLDDDmD",
  ".DmDMWWWmsLLLDDmD.",
  "..DDMWWWmmLLLDDD..",
  "...DMWWWmmLLLDD...",
  "...DMWWWmmLLLDD...",
  "....DMWWmmLLDD....",
  ".....DMWmmLDD.....",
  "......DMWmLD......",
  ".......DWLD.......",
  ".......DWLD.......",
  "......DMWmLD......",
  ".......DWLD.......",
  "....DMWWmmLLDD....",
  "...rrrrrrrrrrrr...",
  "...rPPPPPPPPPPr...",
  "...rPPPPPPPPPPr...",
  "...rBBBBBBBBBBr...",
  "...rBBBBBBBBBBr...",
  "...rPPPPPPPPPPr...",
  "...rPPPPPPPPPPr...",
  "..rppppppppppppr..",
  "..rppppppppppppr..",
  "..rrrrrrrrrrrrrr..",
];
const CUP_INK: Record<string, string> = {
  M: '#8d96a8',
  W: '#f4f7fb',
  m: '#c3cad6',
  L: '#eef1f6',
  D: '#7c8597',
  s: '#9aa3b5',
  w: '#ffffff',
  P: '#2a2f3d',
  p: '#151a24',
  r: '#3a4152',
};
/**
 * The cup as one path per colour (perf: it was a rect per pixel, ~300 nodes a cup, and the trophy cabinet draws ~80 of
 * them, 24,000 elements that every style recalculation had to walk). Same rectangles, same colours, ~10 nodes a cup.
 */
const CUP_PATHS = (() => {
  const byColour = new Map<string, string>();
  PIXEL_CUP.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      const c = row[x];
      let w = 1;
      while (row[x + w] === c) w++;
      if (c !== '.') byColour.set(c, `${byColour.get(c) ?? ''}M${x} ${y}h${w + 0.02}v1.02h-${w + 0.02}z`);
      x += w;
    }
  });
  return [...byColour].map(([c, d]) => ({ c, d }));
})();
export const PixelCup = memo(({ band, className, spark }: { band: string; className?: string; spark?: number }) => (
  <svg viewBox="0 0 18 28" className={className} shapeRendering="crispEdges" aria-hidden="true">
    {CUP_PATHS.map((p) => (
      <path key={p.c} d={p.d} fill={p.c === 'B' ? `hsl(${band})` : CUP_INK[p.c]} />
    ))}
    {spark !== undefined && (
      <g className="px-cup__spark" style={{ '--k': spark } as CSSProperties}>
        <rect x={5} y={0} width={1} height={3} fill="#fff" />
        <rect x={4} y={1} width={3} height={1} fill="#fff" />
      </g>
    )}
  </svg>
));
PixelCup.displayName = 'PixelCup';
export default PixelCup;
