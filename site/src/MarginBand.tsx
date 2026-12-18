// A section laid out like a page of a field guide (layout.tsx MARGIN), shared by the home page and
// the radio guide.
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import { Band, MARGIN, SectionHead } from './layout';

/**
 * A section laid out like a page of a field guide (MARGIN): its heading, lede and any links in the
 * margin column, the content beside it. `id` is the section's (the home page's
 * HOME_SECTIONS); its heading's id follows from it.
 */
export function MarginBand(props: {
  id: string;
  title: string;
  lede?: ReactNode;
  /** Under the heading in the margin column (a price, a link). */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Band id={props.id} wrapClassName={MARGIN.grid}>
      <div className={cn('mb-8 grid gap-4 lg:mb-0', MARGIN.head)}>
        <SectionHead id={headingId(props.id)} title={props.title} lede={props.lede} />
        {props.aside}
      </div>
      <div className={MARGIN.body}>{props.children}</div>
    </Band>
  );
}

/** A section's heading id: its own id and "-title". */
export const headingId = (id: string) => `${id}-title`;
