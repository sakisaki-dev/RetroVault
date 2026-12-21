import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { findNFLTeam } from '@/utils/nflTeams';
import { useFieldArt } from '@/components/teamlab/fieldArt';
import './podiumStage.css';

/**
 * The pass-and-play stage (ported from the NFL edition's PodiumStage): a night stadium in the club's colours, the
 * game's crowd and stand front painted to the club above, two floodlight beams, a spotlight and the painted turf
 * (CSS stand-ins in a build without the game art).
 */
export const PodiumStage = ({ team, children, turf = 'night', className }: { team: string; children: ReactNode; turf?: 'day' | 'night' | 'snow'; className?: string }) => {
  const art = useFieldArt(team || 'Eagles', turf);
  const t = findNFLTeam(team);
  const tint = t ? `hsl(${t.primaryColor})` : 'hsl(var(--gold))';
  return (
    <div className={cn('nsx-stage', className)} style={{ ['--nsx-tint' as string]: tint }}>
      <div className={cn('nsx-stage__crowd', art.crowd && 'nsx-stage__crowd--art')} style={art.crowd ? { backgroundImage: `url(${art.crowd})` } : undefined} aria-hidden="true" />
      {art.stands && <div className="nsx-stage__stands" style={{ backgroundImage: `url(${art.stands})` }} aria-hidden="true" />}
      <span className="nsx-stage__beam nsx-stage__beam--l" aria-hidden="true" />
      <span className="nsx-stage__beam nsx-stage__beam--r" aria-hidden="true" />
      <span className="nsx-stage__spot" aria-hidden="true" />
      <div className={cn('nsx-stage__turf', art.turf && 'nsx-stage__turf--art')} style={art.turf ? { backgroundImage: `url(${art.turf})` } : undefined} aria-hidden="true" />
      <div className="nsx-stage__content">{children}</div>
    </div>
  );
};
