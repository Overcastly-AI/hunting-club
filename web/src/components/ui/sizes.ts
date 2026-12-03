// Web-only component sizes in px, shared by the components and their stylesheets. Sizes
// both platforms use (icons, buttons, the phone tab bar) are ICON_SIZE, BUTTON_HEIGHT,
// BUTTON_PADDING and MOBILE_TAB_BAR_HEIGHT in @huntclub/design.

/** Initials avatars. */
export const AVATAR = { sm: 32, md: 40, lg: 48 } as const;
export type AvatarSize = keyof typeof AVATAR;

/** DataTable body rows. */
export const TABLE_ROW_HEIGHT = 56;

/**
 * The admin's page sizes. The shell itself (sidebar, rail, tab bar) is sized by the UI kit's
 * tokens (uiControl in @huntclub/design); these are what the pages inside it use.
 */
export const SHELL = {
  /** A page's content column (redesign spec 4: `max-w-6xl`). */
  contentMaxWidth: 1152,
  /** The logo mark beside the app's name (redesign spec 6.3). */
  logo: 24,
  /** My club's panel beside the map on desktop (Needs you). */
  sidePanelWidth: 400,
  /** Map heights where the map is not the whole page (phones, beside a table). */
  phoneMapHeight: 580,
  insetMapHeight: 360,
  insetMapHeightPhone: 280,
} as const;

/** How long a toast stays, in ms. */
export const TOAST_DURATION_MS = 5000;

/** How long CopyButton says "Copied", in ms. */
export const COPIED_MS = 2000;
