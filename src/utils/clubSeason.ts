import { openTeamPage } from '@/utils/teamSearch';

/** Opens a club's franchise page (Stats › Teams). RB has one page per club, so the year is ignored. */
export const openClubSeason = (club: string, _season?: number) => openTeamPage(club);
export const prefetchClubSeason = () => undefined;
