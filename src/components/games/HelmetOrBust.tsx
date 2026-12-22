import GameSprite, { type GameSpriteProps, type SpriteSize } from '../GameSprite';

/** A player's bust. (The NFL edition swaps in a club helmet for players it draws as silhouettes; every league player here has art.) */
const HelmetOrBust = ({ player, size = 'm', ...rest }: Omit<GameSpriteProps, 'kind' | 'size'> & { size?: SpriteSize; helmet?: SpriteSize; helmetClassName?: string }) => {
  const { helmet: _h, helmetClassName: _c, ...props } = rest;
  return <GameSprite {...props} player={player} kind="bust" size={size} />;
};

export default HelmetOrBust;
