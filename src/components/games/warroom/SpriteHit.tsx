import type { MouseEvent, ReactNode } from 'react';
import { openPlayerPeek } from '@/components/peek/PlayerPeek';
import { peekKeyProps } from '@/components/peek/peekProps';
import { displayName } from '@/utils/displayName';
import './spriteHit.css';

/** A sprite that opens his quick look on a tap (and on the site's press-and-hold). No key: plain art. */
export const SpriteHit = ({ k, name, children }: { k: string | null | undefined; name: string; children: ReactNode }) => {
  if (!k) return <>{children}</>;
  const open = (e: MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    const keyboard = e.detail === 0;
    openPlayerPeek(k, keyboard ? r.left + r.width / 2 : e.clientX, keyboard ? r.top + r.height / 2 : e.clientY, { keyboard });
  };
  return (
    <button type="button" className="gm-hit" aria-label={`${displayName(name)}, quick look`} onClick={open} {...peekKeyProps(k)}>
      {children}
    </button>
  );
};
