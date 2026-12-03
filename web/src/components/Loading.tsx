import { Skeleton } from '@huntclub/ui/components/skeleton';
import { cn } from '@huntclub/ui/lib/utils';
import { useEffect, useState, type ReactNode } from 'react';

/**
 * What the placeholder looks like, matching the page it stands in for: a page heading and
 * lines (`page`), a table at its own row height (`table`), the readout cards over a table
 * (`stats`), or a map block (`map`).
 */
export type LoadingLayout = 'page' | 'table' | 'stats' | 'map';

/** What screen readers hear while anything loads. */
export const LOADING_LABEL = 'Loading';

/** Nothing is drawn for this long: a quick load never flashes placeholders. */
export const SKELETON_DELAY_MS = 200;

/** Placeholder rows in a table's shape. */
const SKELETON_ROWS = 3;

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
 * layout, so a quick load shows nothing at all.
 */
export function Loading(props: { layout?: LoadingLayout; label?: string }) {
  const layout = props.layout ?? 'page';
  const shown = useDelayed(SKELETON_DELAY_MS);
  return (
    <div
      data-slot="loading"
      data-layout={layout}
      aria-busy="true"
      className={cn('grid gap-3', layout === 'map' ? 'min-h-0 flex-1' : 'pt-6')}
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
          <div className="grid gap-4 sm:grid-cols-3">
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
          <Skeleton data-shape="title" className="h-8 w-48" />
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
    <div data-shape="table" className="grid rounded-lg border border-border">
      {Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <div
          key={i}
          className="flex h-table-row items-center gap-6 border-b border-border px-4 last:border-b-0"
        >
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}
