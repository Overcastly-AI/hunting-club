// What the admin shell tells the pages inside it (no React, so the pages' stylesheet can read it).

/**
 * The height a map page fills (My club, Stands and areas beside its map), set on <main> by the
 * shell for each layout: the window less the tab bar and the safe-area insets on a phone; less
 * the inset's 8 px margins, its 1 px border and the topbar (when the page has one) beside the
 * sidebar.
 */
export const SHELL_VIEW_HEIGHT = '--shell-view-height';

/**
 * A page's content column (redesign spec 4 and 6.1): at most 1152 wide, centred, with the 24
 * gutters beside the sidebar (16 on a phone). The shell puts every page but the map pages in it;
 * a map page's own states (loading, no club) use it too.
 */
export const PAGE_COLUMN = 'mx-auto w-full max-w-6xl px-4 pb-10 docked:px-6';
