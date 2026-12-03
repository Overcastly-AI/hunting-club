// What the admin shell tells the pages inside it (no React, so the pages' stylesheet can read it).

/**
 * The height a map page fills (My club, Stands and areas beside its map), set on <main> by the
 * shell for each layout: the window less the tab bar and the safe-area insets on a phone; less
 * the inset's 8 px margins, its 1 px border and the topbar (when the page has one) beside the
 * sidebar.
 */
export const SHELL_VIEW_HEIGHT = '--shell-view-height';
