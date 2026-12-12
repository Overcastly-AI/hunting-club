import { THEME_ATTRIBUTE } from '@huntclub/design/theme';
import { Skeleton } from '@huntclub/ui/components/skeleton';
import { cn } from '@huntclub/ui/lib/utils';
import { useContext, useEffect, useState, type ReactNode } from 'react';
import { BillingShape } from '../pages/billingCards';
import { PlacesHeaderShape, PlacesListShape } from '../pages/placesCards';
import { InFirstPaint } from './firstPaint';
import { PageHeaderShape } from './PageHeader';
import {
  clubMapPlace,
  clubPanel,
  clubViewGrid,
  panelSection,
  sectionHead,
  sheetFrame,
  sheetGrabber,
  sheetHandle,
} from '../map/classes';
import { useStoredMapStyle, useStoredSurfaceTheme } from '../map/storedMapStyle';
import {
  PAGE_COLUMN,
  PAGE_GUTTERS,
  PLACES_GRID,
  PLACES_MAP_PANE,
  SETTINGS_COLUMN,
} from '../shell/layout';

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

function Shapes(props: { layout: LoadingLayout }) {
  switch (props.layout) {
    case 'club':
      return <ClubShape />;
    case 'panel':
      return <NeedsYouShape />;
    case 'billing':
      return <BillingShape />;
    case 'places':
      // Stands and zones: its header and cards beside its map (or under the map's band on a
      // phone), an admin's Add stand in the header as the page draws it.
      return (
        <div className={cn(SHAPE_GRID, PLACES_GRID, 'min-h-0 flex-1')}>
          <div
            data-shape="places-list"
            className={cn(SHAPE_GRID, 'min-w-0 content-start', PAGE_GUTTERS)}
          >
            <PlacesHeaderShape />
            <PlacesListShape />
          </div>
          <MapGround className={PLACES_MAP_PANE} />
        </div>
      );
    case 'placesCards':
      return <PlacesListShape />;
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
    case 'settings':
      return (
        <div data-shape="settings" className={SETTINGS_COLUMN}>
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} data-shape="card" className="h-40 rounded-lg" />
          ))}
        </div>
      );
    case 'page':
      return (
        <>
          <Skeleton data-shape="title" className="h-8 w-48 max-w-full" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className={cn('h-4', i === 2 ? 'w-1/2' : 'w-full max-w-column')} />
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

/**
 * A map's place before its tiles: the stored map style's own ground (`--map-style-ground`, as
 * the map itself fills before its tiles draw), never the skeleton's grey and never another
 * style's colour first (UI review 2026-12-09: grey, then an olive fill, then the map).
 */
function MapGround(props: { className?: string }) {
  const style = useStoredMapStyle();
  return (
    <div
      data-shape="map"
      aria-hidden
      {...(useContext(InFirstPaint) ? {} : style)}
      className={cn('bg-(--map-style-ground)', props.className)}
    />
  );
}

/**
 * My club's view as it lands (redesign spec 6.4): the map in its style's ground, under the
 * sheet's peek with its header row (the next time, the Needs you chip and Show more) on a phone,
 * or beside the side panel's Today and Needs you rows on a desktop. Same frame, same classes as
 * ClubView and MapSheet, so nothing moves when the club arrives (UI review 2026-12-09).
 */
function ClubShape() {
  // The sheet and the desktop's side panel in the surfaces' theme of the stored style (Red light's
  // reds, Night Scout's dark), as MapSheet and ClubView draw them; none in the first paint, built
  // before any choice is known.
  const surfaces = useStoredSurfaceTheme();
  const theme = useContext(InFirstPaint) ? {} : { [THEME_ATTRIBUTE]: surfaces };
  return (
    <div data-shape="club" className={cn(SHAPE_GRID, clubViewGrid)}>
      <MapGround className={clubMapPlace} />
      <div
        data-shape="sheet"
        {...theme}
        className={cn(sheetFrame, 'h-(--map-chrome-sheet-peek) min-w-0 lg:hidden')}
      >
        <div data-shape="sheet-head" className={cn(sheetHandle, 'min-w-0')}>
          <span aria-hidden className={sheetGrabber} />
          <Skeleton className="h-5 w-40 min-w-0" />
          <Skeleton data-shape="chip" className="h-6 w-24 min-w-0 rounded-full" />
          <Skeleton className="ml-auto size-hit min-w-0" />
        </div>
        <NeedsYouShape />
      </div>
      <div data-shape="panel" {...theme} className={cn(clubPanel, 'hidden min-w-0 lg:flex')}>
        <div className={cn(SHAPE_GRID, panelSection, 'gap-3')}>
          <div className="flex min-w-0 items-center justify-between gap-2">
            <Skeleton className="h-6 w-20 min-w-0" />
            <Skeleton className="h-4 w-16 min-w-0" />
          </div>
          <Skeleton className="h-16 rounded-lg" />
        </div>
        <NeedsYouShape />
      </div>
    </div>
  );
}

/** The club panel's Needs you section: its head, then rows of a tile, two lines and an action. */
function NeedsYouShape() {
  return (
    <div data-shape="needs-you" className={cn(SHAPE_GRID, panelSection, 'gap-1')}>
      <div className={cn(sectionHead, 'min-w-0')}>
        <Skeleton className="h-4 w-24 min-w-0" />
      </div>
      {Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <div key={i} data-shape="row" className="flex min-w-0 items-center gap-3 py-2.5">
          <Skeleton className="size-7 shrink-0" />
          <div className={cn(SHAPE_GRID, 'min-w-0 flex-1 gap-1.5')}>
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-3 w-28 max-w-full" />
          </div>
          <Skeleton className="h-8 w-20 min-w-0 shrink-0" />
        </div>
      ))}
    </div>
  );
}
