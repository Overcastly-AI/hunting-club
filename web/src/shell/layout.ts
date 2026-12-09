// What the admin shell tells the pages inside it (no React, so the pages' stylesheet can read it).

/**
 * The height a map page fills (My club, Stands and zones beside its map), set on <main> by the
 * shell for each layout: the window less the tab bar, its 1 px top border (TAB_BAR_FRAME: it
 * covered the page's last pixel, and the sheet's 48 px peek row with it, UAT 2026-12-09) and the
 * safe-area insets on a phone; less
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

/**
 * Billing's two columns beside the sidebar (the plan and its payment, then the invoices); one
 * column on a phone, never wider than it. Its loading placeholder is the same layout
 * (pages/billingCards.tsx). What needs attention (BILLING_PLACE.notice) comes under the plan
 * beside the sidebar and under the invoices on a phone, never above the cards: the placeholder
 * cannot know it is coming, so the cards stand still when it does (UI review 2026-12-09, round 4).
 * Its second row takes the invoices' extra height, so the notice sits right under the plan.
 */
export const BILLING_GRID =
  'grid grid-cols-[minmax(0,1fr)] items-start gap-4 docked:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] docked:grid-rows-[auto_1fr]';

/** Where each of Billing's parts goes in BILLING_GRID. */
export const BILLING_PLACE = {
  plan: 'row-start-1 docked:col-start-1',
  invoices: 'row-start-2 docked:col-start-2 docked:row-span-2 docked:row-start-1',
  notice: 'row-start-3 docked:col-start-1 docked:row-start-2',
} as const;

/**
 * The shell's inset around every page (Shell, and its placeholder ShellSkeleton): on a phone clear
 * of the notch, the home indicator and the tab bar with its border; beside the sidebar, the inset's margins, border
 * and the 48 px topbar. Each sets SHELL_VIEW_HEIGHT for its layout.
 */
export const SHELL_INSET = [
  'pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[calc(var(--ui-tab-bar)+1px+env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] docked:p-0',
  '[--shell-view-height:calc(100dvh-var(--ui-tab-bar)-1px-env(safe-area-inset-top)-env(safe-area-inset-bottom))]',
  'docked:[--shell-view-height:calc(100dvh-var(--spacing)*16-2px)]',
].join(' ');

/** The 48 px topbar over the page beside the sidebar; none on a phone. */
export const SHELL_TOPBAR =
  'hidden h-12 shrink-0 items-center gap-2 border-b border-border px-3 docked:flex';

/** The phone's tab bar frame (redesign spec 6.2): fixed at the bottom over the home indicator. */
export const TAB_BAR_FRAME =
  'fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] docked:hidden';

/** The tab bar's row: its five tabs share the width, 56 tall. */
export const TAB_BAR_ROW = 'm-0 grid h-tab-bar list-none grid-cols-5 p-0';
