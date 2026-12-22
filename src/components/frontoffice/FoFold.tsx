import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

/** A Front Office section that folds away: its title is the toggle (owner: "make this and the rivlarly tab collpsible"). Closed by default. */
const FoFold = ({ id, title, note, children }: { id: string; title: string; note?: ReactNode; children: ReactNode }) => (
  <section aria-labelledby={id}>
    <details className="fo-fold group">
      <summary className="fo-fold__sum">
        <h2 id={id} className="section-title min-w-0 flex-1">
          {title}
        </h2>
        {note && <span className="fo-fold__note">{note}</span>}
        <ChevronDown className="fo-fold__chev h-5 w-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-3 pt-3">{children}</div>
    </details>
  </section>
);

export default FoFold;
