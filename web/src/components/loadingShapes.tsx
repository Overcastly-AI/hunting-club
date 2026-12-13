// The placeholder's shapes for each LoadingLayout (Loading.tsx): each page's frame drawn as bars
// at its own size, so nothing moves when the page arrives.
import { THEME_ATTRIBUTE } from '@huntclub/design/theme';
import { Skeleton } from '@huntclub/ui/components/skeleton';
import { cn } from '@huntclub/ui/lib/utils';
import { useContext } from 'react';
import { BillingShape } from '../pages/billingShapes';
import { PlacesHeaderShape, PlacesListShape } from '../pages/placesCards';
import { InFirstPaint } from './firstPaint';
import type { LoadingLayout } from './Loading';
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
import { PAGE_GUTTERS, PLACES_GRID, PLACES_MAP_PANE, SETTINGS_COLUMN } from '../shell/layout';

/**
 * Every grid in the placeholder has one `minmax(0, 1fr)` column, never an `auto` one: an auto
 * track grows to its content's min-content width, so the table rows' fixed cell widths would
 * hold the page open past a phone's width (28 px at 390). The cells then shrink with the row.
 */
export const SHAPE_GRID = 'grid grid-cols-1';

/** Placeholder rows in a table's shape. */
const SKELETON_ROWS = 3;

export function Shapes(props: { layout: LoadingLayout }) {
  switch (props.layout) {
    case 'club':
      return <ClubShape />;
    case 'panel':
      return <NeedsYouShape />;
    case 'billing':
      return <BillingShape />;
    case 'places':
      return <PlacesShape />;
    case 'placesCards':
      return <PlacesListShape />;
    case 'table':
      return <TableShape />;
    case 'stats':
      return <StatsShape />;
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

/**
 * Stands and zones: its header and cards beside its map (or under the map's band on a phone), an
 * admin's Add stand in the header as the page draws it.
 */
function PlacesShape() {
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
}

/** The readout cards over a table. */
function StatsShape() {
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
