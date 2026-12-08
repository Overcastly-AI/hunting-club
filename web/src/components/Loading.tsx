import { Skeleton } from '@huntclub/ui/components/skeleton';
import { cn } from '@huntclub/ui/lib/utils';
import { useEffect, useState, type ReactNode } from 'react';
import { PAGE_COLUMN, PAGE_GUTTERS, PLACES_GRID, PLACES_MAP_PANE } from '../shell/layout';

/**
 * What the placeholder looks like, matching the page it stands in for: a page heading and
 * lines (`page`), a table at its own row height (`table`), the readout cards over a table
 * (`stats`), a map block (`map`), or Stands and zones' tables beside its map (`places`).
 */
export const LOADING_LAYOUTS = ['page', 'table', 'stats', 'map', 'places'] as const;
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

/**
 * When the current run of placeholders began (Date.now), and when the last one went: the
 * app's code, the session, the page's code and its data each load behind a placeholder of their
 * own, one after the other. Each waiting its own SKELETON_DELAY_MS left the page blank for most
 * of a slow load (UI review 2026-12-08: blank for about 1.5 s), so the delay counts once, from
 * the first of a run; a placeholder within RUN_GAP_MS of the last one continues the run.
 */
const run = { start: 0, mounted: 0, ended: -Infinity };
export const RUN_GAP_MS = 100;

/** Forget the run, as a fresh tab has none (each test starts with one). */
export function resetLoadingRun() {
  Object.assign(run, { start: 0, mounted: 0, ended: -Infinity });
}

/** How long this placeholder still waits before drawing its shapes, ms (0: draw them now). */
function joinRun(now: number): number {
  // A clock that went back (a test's fake clock) starts a run too.
  const gap = now - run.ended;
  if (run.mounted === 0 && (gap > RUN_GAP_MS || gap < 0)) run.start = now;
  run.mounted += 1;
  return Math.max(0, SKELETON_DELAY_MS - (now - run.start));
}

function leaveRun(now: number) {
  run.mounted = Math.max(0, run.mounted - 1);
  if (run.mounted === 0) run.ended = now;
}

/** True once the run's delay is over (at once when this placeholder continues a long run). */
function useRunDelay(): boolean {
  const [wait] = useState(() => joinRun(Date.now()));
  const [due, setDue] = useState(wait <= 0);
  useEffect(() => () => leaveRun(Date.now()), []);
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setDue(true), wait);
    return () => clearTimeout(timer);
  }, [wait]);
  return due;
}

/**
 * The one loading state: a polite status says "Loading" at once; the placeholder shapes (the
 * kit's Skeleton, still under reduced motion) follow after SKELETON_DELAY_MS in the page's
 * layout, so a quick load shows nothing at all, and a slow one is never blank past that delay.
 * `heading`: the page's own header is not drawn yet (its code is loading), so the shapes start
 * with its title and line. `padded`: where nothing around it gives the page's column (a page's
 * code still loading, or a map page's own), it takes PAGE_COLUMN itself, so the page that
 * replaces it starts where it did.
 */
export function Loading(props: {
  layout?: LoadingLayout | undefined;
  label?: string;
  padded?: boolean;
  heading?: boolean;
}) {
  const layout = props.layout ?? 'page';
  const shown = useRunDelay();
  const edge = layout === 'map' || layout === 'places';
  return (
    <div
      data-slot="loading"
      data-layout={layout}
      aria-busy="true"
      className={cn(
        SHAPE_GRID,
        'gap-3',
        edge ? 'min-h-0 flex-1' : 'pt-6',
        props.padded && !edge && PAGE_COLUMN,
      )}
    >
      <span role="status" aria-live="polite" className="sr-only">
        {props.label ?? LOADING_LABEL}
      </span>
      {shown ? (
        <>
          {props.heading && !edge && layout !== 'page' ? <HeadingShape /> : null}
          <Shapes layout={layout} />
        </>
      ) : null}
    </div>
  );
}

/** A page header's place: its title and its one muted line, as PageHeader draws them. */
function HeadingShape() {
  return (
    <div data-shape="heading" className={cn(SHAPE_GRID, 'mb-4 gap-2')}>
      <Skeleton data-shape="title" className="h-8 w-48 max-w-full" />
      <Skeleton className="h-4 w-full max-w-md" />
    </div>
  );
}

function Shapes(props: { layout: LoadingLayout }) {
  switch (props.layout) {
    case 'map':
      return <Skeleton data-shape="map" className="h-full min-h-72 rounded-none" />;
    case 'places':
      // Stands and zones: its tables beside its map (or under the map's band on a phone).
      return (
        <div className={cn(SHAPE_GRID, PLACES_GRID, 'min-h-0 flex-1')}>
          <div
            data-shape="places-list"
            className={cn(SHAPE_GRID, 'min-w-0 content-start gap-3 pt-6', PAGE_GUTTERS)}
          >
            <HeadingShape />
            <TableShape />
            <TableShape />
          </div>
          <Skeleton data-shape="map" className={cn(PLACES_MAP_PANE, 'rounded-none')} />
        </div>
      );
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
