import { cn } from '@huntclub/ui/lib/utils';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { InFirstPaint } from './firstPaint';
import { SHAPE_GRID, Shapes } from './loadingShapes';
import { PageHeaderShape } from './PageHeader';
import { PAGE_COLUMN } from '../shell/layout';

/**
 * What the placeholder looks like, matching the page it stands in for: a page heading and
 * lines (`page`), a table at its own row height (`table`), the readout cards over a table
 * (`stats`), My club's view (`club`: its map under the sheet's header row, or beside the side
 * panel), the club panel's Needs you rows (`panel`), Stands and zones' header and cards beside
 * its map (`places`) or its cards alone under the page's own header (`placesCards`), or Billing's
 * plan card beside its invoices (`billing`), or Club settings' column of cards (`settings`).
 */
export const LOADING_LAYOUTS = [
  'page',
  'table',
  'stats',
  'club',
  'panel',
  'places',
  'placesCards',
  'billing',
  'settings',
] as const;
export type LoadingLayout = (typeof LOADING_LAYOUTS)[number];

/** A map page's own placeholder: it runs edge to edge in the shell, never in the page's column. */
export const edgeLayout = (layout: LoadingLayout | undefined): boolean =>
  layout === 'club' || layout === 'places';

/** What screen readers hear while anything loads. */
export const LOADING_LABEL = 'Loading';

/** Nothing is drawn for this long: a quick load never flashes placeholders. */
export const SKELETON_DELAY_MS = 200;

/**
 * When the current run of placeholders began (Date.now), and when the last one went: the
 * app's code, the session, the page's code and its data each load behind a placeholder of their
 * own, one after the other. Each waiting its own SKELETON_DELAY_MS left the page blank for most
 * of a slow load (UI review 2026-12-08: blank for about 1.5 s), so the delay counts once, from
 * the first of a run; a placeholder within RUN_GAP_MS of the last one continues the run.
 */
const run = { start: 0, mounted: 0, ended: -Infinity, continued: false };
export const RUN_GAP_MS = 100;

/** Forget the run, as a fresh tab has none (each test starts with one). */
export function resetLoadingRun() {
  Object.assign(run, { start: 0, mounted: 0, ended: -Infinity, continued: false });
}

/**
 * The page has shown placeholders since before the app ran (index.html's first paint): the
 * first placeholder React draws continues that run, its shapes at once, so the hand-over never
 * blanks for the delay.
 */
export function continueLoadingRun() {
  run.continued = true;
}

/** How long this placeholder still waits before drawing its shapes, ms (0: draw them now). */
function joinRun(now: number): number {
  // A clock that went back (a test's fake clock) starts a run too.
  const gap = now - run.ended;
  if (run.continued) {
    run.continued = false;
    run.start = now - SKELETON_DELAY_MS;
  } else if (run.mounted === 0 && (gap > RUN_GAP_MS || gap < 0)) run.start = now;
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
 * with its place (PageHeaderShape: the header's frame, its title and line at their own line
 * heights). `padded`: where nothing around it gives the page's column (a page's code still
 * loading, or a map page's own), it takes PAGE_COLUMN itself, so the page that replaces it
 * starts where it did. `shape`: a section's own placeholder (its rows, drawn as the section draws
 * them) in place of a page's layout, for a part of a page that loads on its own.
 */
export function Loading(props: {
  layout?: LoadingLayout | undefined;
  label?: string;
  padded?: boolean;
  heading?: boolean;
  shape?: ReactNode;
}) {
  const layout = props.layout ?? 'page';
  const due = useRunDelay();
  const shown = useContext(InFirstPaint) || due;
  const edge = edgeLayout(layout);
  // The page's header is drawn in its place (PageHeaderShape, the header's own frame), never
  // on a map page (its own header is in its list pane) or the club panel's rows.
  const header = props.heading === true && !edge && layout !== 'page' && layout !== 'panel';
  const shapes = props.shape ?? <Shapes layout={layout} />;
  return (
    <div
      data-slot="loading"
      data-layout={layout}
      aria-busy="true"
      className={cn(
        SHAPE_GRID,
        !header && 'gap-3',
        // Under a page's header its content starts at the header's edge, as the page's does;
        // `page` draws its own title, so it starts where a header's title would.
        edge ? 'min-h-0 flex-1' : layout === 'page' && !props.shape && 'pt-6',
        props.padded && !edge && PAGE_COLUMN,
      )}
    >
      <span role="status" aria-live="polite" className="sr-only">
        {props.label ?? LOADING_LABEL}
      </span>
      {shown ? (
        header ? (
          <>
            <PageHeaderShape />
            <div className={cn(SHAPE_GRID, 'gap-3')}>{shapes}</div>
          </>
        ) : (
          shapes
        )
      ) : null}
    </div>
  );
}
