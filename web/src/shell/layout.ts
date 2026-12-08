// What the admin shell tells the pages inside it (no React, so the pages' stylesheet can read it).

/**
 * The height a map page fills (My club, Stands and zones beside its map), set on <main> by the
 * shell for each layout: the window less the tab bar and the safe-area insets on a phone; less
 * the inset's 8 px margins, its 1 px border and the topbar (when the page has one) beside the
 * sidebar.
 */
export const SHELL_VIEW_HEIGHT = '--shell-view-height';

/** A page's side gutters (redesign spec 4 and 6.1): 24 beside the sidebar, 16 on a phone. */
export const PAGE_GUTTER_X = 'px-4 docked:px-6';

/** The gutters and the room under a page's last line: a map page's own pane of content. */
export const PAGE_GUTTERS = `${PAGE_GUTTER_X} pb-10`;

/**
 * A page's content column (redesign spec 4 and 6.1): at most 1152 wide, centred, in the page's
 * gutters. The shell puts every page but the map pages in it; a map page's own states (loading,
 * no club) and anything that stands in for a page before it loads use it too.
 */
export const PAGE_COLUMN = `mx-auto w-full max-w-6xl ${PAGE_GUTTERS}`;

/**
 * Stands and zones' two panes (redesign spec 6.6): the lists beside the club's map, 640 at most
 * and never more than 62% of the view beside the sidebar; half and half on a phone on its side;
 * stacked on a phone upright. Its loading placeholder takes the same grid.
 */
export const PLACES_GRID =
  'grid docked:h-(--shell-view-height) docked:grid-cols-[minmax(0,min(640px,62%))_minmax(0,1fr)] short:h-(--shell-view-height) short:grid-cols-[min(var(--map-chrome-sheet-side-width),50%)_minmax(0,1fr)]';

/**
 * Stands and zones' map pane: a band over the lists on a phone (sticky, so a row tapped shows its
 * place), the right pane beside them on a desktop or a phone on its side, 1 px `--border` between.
 */
export const PLACES_MAP_PANE =
  'sticky top-0 z-2 order-first h-[40dvh] border-b border-border docked:static docked:order-none docked:h-auto docked:min-h-0 docked:border-b-0 docked:border-l short:static short:order-none short:h-auto short:min-h-0 short:border-b-0 short:border-l';
