import { cn } from '@/lib/utils';
import type { Mark } from '@/utils/playoffPicture';
import './playoffs.css';

const TAG_TITLE: Record<Mark, string> = {
  z: 'Clinched the top seed and the bye',
  y: 'Clinched the division',
  x: 'Clinched a playoff spot',
  e: 'Eliminated',
};
/** x clinched a spot, y the division, z the top seed and bye, e eliminated: the marks the bound check proved. */
export const ClinchTag = ({ tag }: { tag?: Mark | null }) =>
  tag ? (
    <span className={cn('po-tag', `po-tag--${tag}`)} title={TAG_TITLE[tag]} aria-label={TAG_TITLE[tag]}>
      {tag}
    </span>
  ) : null;
