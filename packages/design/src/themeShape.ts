/** A theme's shape (theme.ts): its colour tokens and effects, and the HUD's and map backing's alphas. */

/** Hex colours of one theme. Every theme defines every name. */
export interface ThemeColors {
  /** The page; also the tab bar, the admin rail and text fields (the direction's pit). */
  readonly canvas: string;
  /** Anything floating on the map; sheets, panels, dialogs and tables (the direction's plate). */
  readonly plate: string;
  /** Secondary buttons, table heads, the selected row. */
  readonly raised: string;
  /** A raised control while hovered or pressed. */
  readonly pressed: string;
  /** Hairlines that divide cells and rows (the direction's hair; nothing depends on seeing them). */
  readonly borderSubtle: string;
  /** Outlines of controls (the direction's edge): 3:1 on every surface. */
  readonly borderControl: string;
  /** Words and readouts (the direction's ink). */
  readonly text: string;
  /** Second-line text (the direction's quiet). */
  readonly textSecondary: string;
  /** Disabled labels and placeholders only: still 4.5:1 on every surface. */
  readonly textTertiary: string;
  /** Fill of the main action, the selected item and you (the direction's blaze). */
  readonly accent: string;
  readonly accentHover: string;
  /** Edge of an accent fill. Light: a deeper orange, because orange alone does not pass 3:1 on white. */
  readonly accentBorder: string;
  /** Text and icons on an accent fill: near-black. White on accent is banned (2.6:1). */
  readonly onAccent: string;
  /** Orange as text: only the "You" map label (redesign spec 1.2). */
  readonly accentText: string;
  /** Focus ring, on :focus-visible only (orange as text, so it passes 3:1). */
  readonly focusRing: string;
  readonly success: string;
  readonly successTint: string;
  readonly onSuccess: string;
  /** A position heard just now (the solid freshness ring); "Open"; mesh connected. */
  readonly fresh: string;
  /** A position not heard just now (the broken freshness ring). */
  readonly stale: string;
  /** Ask for a Hand (the direction's lantern) and the warning tone. Never styled like 911. */
  readonly warning: string;
  /** Ask for a Hand's wash and the warning tint (the direction's lantern-wash). */
  readonly warningTint: string;
  /** Destructive actions and errors. */
  readonly danger: string;
  readonly dangerTint: string;
  /** Text on a filled danger button (the confirm step only). */
  readonly onDanger: string;
  /** The unread badge and the north arrow: the only other red. */
  readonly alert: string;
  readonly onAlert: string;
  readonly info: string;
  readonly infoTint: string;
  /** The wind arrow in the conditions readout. */
  readonly wind: string;
  /** The club's property line over the map (the same in both themes). */
  readonly mapLine: string;
  /** The dark casing under the property line (the same in both themes). */
  readonly mapCasing: string;
  /**
   * A tooltip's fill (an icon button's name on hover or keyboard focus). Daylight: the ink,
   * inverted. Field and Red light: their raised fill, never a light slab over a night map (UI
   * Director's review of PR 370, 2026-12-11: Night Scout's stack tooltip was #ECEEEC).
   */
  readonly tooltip: string;
  /** A tooltip's words. */
  readonly onTooltip: string;
  /**
   * The plate a QR code is shown on: light in dark and daylight alike (the field ink, the light
   * qrSvg fills the code's own quiet zone with), since a phone camera reads a QR code dark on
   * light only. Red light: its brightest red, never white.
   */
  readonly qrPlate: string;
}

/**
 * Elevation and the HUD (docs/design/redesign-spec.md 1.4): CSS values, not contrast-checked.
 * Shadows only go under things that float (the HUD, popovers, dialogs, sheets, map markers);
 * cards on a page never get one.
 */
export interface ThemeEffects {
  /** Button outline, Input, the active Tabs trigger. */
  readonly shadowXs: string;
  /** Popover, DropdownMenu, Select content, Tooltip. */
  readonly shadowMd: string;
  /** Dialog, Sheet and every HUD object. */
  readonly shadowLg: string;
  /** The map's bottom sheet, cast up over the map from its top edge (redesign spec 6.5). */
  readonly shadowSheet: string;
  /** Behind a Dialog and a modal Sheet. */
  readonly scrim: string;
  /** The HUD fill: `plate` at HUD_ALPHA over the map (#RRGGBBAA). */
  readonly hud: string;
  /** The HUD's 1 px edge over imagery. */
  readonly hudBorder: string;
}

export interface Theme {
  /** CSS `color-scheme` for native controls and scrollbars. */
  readonly colorScheme: 'dark' | 'light';
  readonly colors: ThemeColors;
  readonly effects: ThemeEffects;
}

/** The HUD (map pill, icon group, layers popover) is `plate` at 92% over the map. */
export const HUD_ALPHA = 0.92;

/**
 * The map backing (a map style's picture's `backing`, colors.ts `stylePictures`) is its halo at
 * 72% over the map: translucent, so the ground still shows through, yet the map's words on it read over any
 * imagery and every basemap (UI Director's review, 2026-12-10: place labels ran under the scale).
 */
export const MAP_BACKING_ALPHA = 0.72;

/** `hex` at `alpha` as #RRGGBBAA (the HUD fill, the map backing). */
export const withAlpha = (hex: string, alpha: number) =>
  `${hex}${Math.round(alpha * 255)
    .toString(16)
    .toUpperCase()
    .padStart(2, '0')}`;
