import { Skeleton } from '@huntclub/ui/components/skeleton';
import { cn } from '@huntclub/ui/lib/utils';
import { useEffect, useState, type ReactNode } from 'react';
import { PAGE_COLUMN } from '../shell/layout';

/**
 * What the placeholder looks like, matching the page it stands in for: a page heading and
 * lines (`page`), a table at its own row height (`table`), the readout cards over a table
 * (`stats`), or a map block (`map`).
 */
export const LOADING_LAYOUTS = ['page', 'table', 'stats', 'map'] as const;
export type LoadingLayout = (typeof LOADING_LAYOUTS)[number];

/** What screen readers hear while anything loads. */
export const LOADING_LABEL = 'Loading';

/** Nothing is drawn for this long: a quick load never flashes placeholders. */
export const SKELETON_DELAY_MS = 200;

/** Placeholder rows in a table's shape. */
const SKELETON_ROWS = 3;

/**
 * Every grid in the placeholder has one `minmax(0, 1fr)` column, never an `auto` one: an auto
 * track grows to its content's min-content width, so the table rows' fixed cell widths would
 * hold the page open past a phone's width (28 px at 390). The cells then shrink with the row.
 */
const SHAPE_GRID = 'grid grid-cols-1';

/** True once `ms` have passed since mount. */
function useDelayed(ms: number): boolean {
  const [due, setDue] = useState(ms <= 0);
  useEffect(() => {
    if (ms <= 0) return;
    const timer = setTimeout(() => setDue(true), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  return due;
}

/**
 * The one loading state: a polite status says "Loading" at once; the placeholder shapes (the
 * kit's Skeleton, still under reduced motion) follow after SKELETON_DELAY_MS in the page's
 * layout, so a quick load shows nothing at all. `padded`: where nothing around it gives the
 * page's column (a page's code still loading, or a map page's own), it takes PAGE_COLUMN
 * itself, so the page that replaces it starts where it did.
 */
export function Loading(props: { layout?: LoadingLayout; label?: string; padded?: boolean }) {
  const layout = props.layout ?? 'page';
  const shown = useDelayed(SKELETON_DELAY_MS);
  return (
    <div
      data-slot="loading"
      data-layout={layout}
      aria-busy="true"
      className={cn(
        SHAPE_GRID,
        'gap-3',
        layout === 'map' ? 'min-h-0 flex-1' : 'pt-6',
        props.padded && PAGE_COLUMN,
      )}
    >
      <span role="status" aria-live="polite" className="sr-only">
        {props.label ?? LOADING_LABEL}
      </span>
      {shown ? <Shapes layout={layout} /> : null}
    </div>
  );
}

function Shapes(props: { layout: LoadingLayout }) {
  switch (props.layout) {
    case 'map':
      return <Skeleton data-shape="map" className="h-full min-h-72 rounded-none" />;
    case 'table':
      return <TableShape />;
    case 'stats':
      return (
        <>
          <div className={cn(SHAPE_GRID, 'gap-4 sm:grid-cols-3')}>
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} data-shape="tile" className="h-24 rounded-lg" />
            ))}
          </div>
          <TableShape />
        </>
      );
    case 'page':
      return (
        <>
          <Skeleton data-shape="title" className="h-8 w-48 max-w-full" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className={cn('h-4', i === 2 ? 'w-1/2' : 'w-full max-w-xl')} />
          ))}
        </>
      );
  }
}

/** A table's placeholder: its frame and rows at the row height, no header words to invent. */
function TableShape() {
  return (
    <div data-shape="table" className={cn(SHAPE_GRID, 'rounded-lg border border-border')}>
      {Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <div
          key={i}
          className="flex h-table-row min-w-0 items-center gap-6 border-b border-border px-4 last:border-b-0"
        >
          <Skeleton className="h-4 w-40 min-w-0" />
          <Skeleton className="h-4 w-24 min-w-0" />
          <Skeleton className="h-4 w-16 min-w-0" />
        </div>
      ))}
    </div>
  );
}
