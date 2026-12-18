/** Minimum tap target everywhere (owner rule): also the floor the smallest controls are drawn at. */
const MIN_TAP_TARGET = 48;
/** Check In's controls for a gloved thumb (Design, 2026-12-17): above the tap floor. */
const GLOVED_TAP_TARGET = 54;
/** The largest corner radius: a sheet's top corners, dialogs, and Check In's plate. */
const RADIUS_XL = 16;

/** Shape and size tokens in px from the design system. */
export const sizes = {
  /** Minimum tap target everywhere. */
  minTapTarget: MIN_TAP_TARGET,
  /** Round map controls (layers, north-up, center on me). */
  control: 52,
  /** Width of the halo behind all map text (redesign spec 2: 3 px; `mapChrome.labels.text.halo`). */
  mapHaloWidth: 3,
  /** Club stand marker (rounded square). */
  standMarker: 38,
  /** Your orange dot. */
  youDot: 24,
  /** Pulse around your dot at its largest. */
  youPulse: 56,
  /** Small drawn icons inside controls and markers. */
  icon: 22,
  /** Height of the scale bar's end ticks. */
  scaleBarTick: 8,
  /** Thin strokes in drawn icons and the scale bar. */
  hairline: 2,
  /** Outline of a control (button, field, stand marker): 1.5 px, so it reads at a glance. */
  controlBorder: 1.5,
  /** Outline of the selected option (a basemap, a check-in mode): 2 px of accent edge. */
  selectedBorder: 2,
  /**
   * A check-in mode tile (At a stand, In an area, Right here, On the move), icon beside its word:
   * 54 for a gloved thumb (Design, 2026-12-17; UI review 2026-12-03 had raised 44 to 48).
   */
  modeButton: GLOVED_TAP_TARGET,
  /** The slide-to-confirm track (check in, check out, Ask for a Hand): 54, as above. */
  slideTrack: GLOVED_TAP_TARGET,
  /**
   * The corner of Check In's plate, the tactile card its slide sits on (Design, 2026-12-17: the
   * card surface, a 1 px hairline edge), rather than a flat toolbar.
   */
  checkInPlateRadius: RADIUS_XL,
  /** A row in a sheet list (stands to check in at, map layers). */
  listRow: 56,
  /** The radio mark at the end of a pick-one row. */
  radioMark: 26,
  /** The dot inside a chosen radio mark. */
  radioDot: 14,
  /** A basemap thumbnail's picture in the layers sheet. */
  swatchHeight: 56,
  /** The on/off switch's track and knob. */
  switchWidth: 46,
  switchHeight: 28,
  switchKnob: 18,
  /** The mesh status dot. */
  meshDot: 10,
  /** The grab handle on top of a sheet. */
  grabberWidth: 36,
  grabberHeight: 4,
  /** The strip of map above the chat thread, and the peek of map above Check In. */
  chatMapStrip: 96,
  checkInMapPeek: 180,
  /** The orange edge on your own message. */
  mineEdge: 3,
} as const;

/** Opacity levels used on the map. */
export const opacity = {
  /** Positions older than 10 min, so nobody mistakes them for live. */
  faded: 0.5,
  /** Fill of your scent cone. */
  scentFill: 0.22,
  /** Outline of your scent cone. */
  scentLine: 0.8,
  /** Pressed buttons. */
  pressed: 0.7,
  /** Backing of a marker plate over the aerial, so busy imagery never shows through its text. */
  markerPlate: 0.94,
  /** A map beside a form (web sign-in, redesign spec 6.3): the aerial at 45% over the plain ground, a quiet backdrop. */
  backdrop: 0.45,
} as const;

/**
 * Corner radii in px (docs/DESIGN.md "Self-critique"): three radii with jobs, plus round.
 * Never one radius on everything regardless of hierarchy.
 */
const radius = {
  /** A marker plate (the name tag beside a marker); badges and other small tags. */
  sm: 6,
  /** Controls: buttons, inputs, selects, segmented controls. */
  md: 10,
  /** Plates: anything floating on the map, panels, tables. */
  lg: 12,
  /** The top corners of a sheet; dialogs. */
  xl: RADIUS_XL,
  /** Hunters, avatars, switches: round things only. */
  full: 999,
} as const;

export const radii = {
  ...radius,
  /** The map's control plate (Layers, North, Find me). */
  control: radius.lg,
  /** Club stand markers. */
  standMarker: 9,
  /** The name tag beside a marker. */
  markerPlate: radius.sm,
  primaryButton: radius.md,
  /** Top corners of the bottom sheet. */
  sheetTop: radius.xl,
} as const;

/** The 4/8 spacing scale in px (the 2026-11-26 brief, 4.3, in git history of docs/UI_REDESIGN.md): `space-1` … `space-16`. */
export const space = {
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

/** The spacing scale plus the original xs–xl names, kept as aliases. */
export const spacing = {
  ...space,
  xs: space[1],
  sm: space[2],
  md: space[4],
  lg: space[6],
  xl: space[8],
} as const;

/**
 * Layout breakpoints in px: tablet from 640, desktop from 1024. A phone is narrower than
 * `phone` held upright, or shorter than `shortHeight` on its side (every iPhone in landscape
 * is 640 to 932 px wide but at most 430 px tall).
 */
export const breakpoints = {
  phone: 480,
  tablet: 640,
  desktop: 1024,
  shortHeight: 480,
} as const;

/**
 * A short window: under the desktop width and under `breakpoints.shortHeight` tall, so a phone on
 * its side (or a short split-screen window). The one rule: the web reads it as `SHORT_MEDIA`, the
 * app as `isShortWindow` on its window's size.
 */
export const SHORT_WINDOW = {
  maxWidth: breakpoints.desktop - 1,
  maxHeight: breakpoints.shortHeight - 1,
} as const;

/** Whether a window this many px wide and tall is short (`SHORT_WINDOW`). */
export const isShortWindow = (width: number, height: number) =>
  width <= SHORT_WINDOW.maxWidth && height <= SHORT_WINDOW.maxHeight;

/**
 * The phone tab bar's height in px, above the bottom safe area: `tall` on most windows (the web's
 * fixed bar; the app's grows from the icon over its label with the text size, never under it),
 * `short` on a short window (`isShortWindow`, the web's `SHORT_MEDIA`): one tap target tall, each
 * word beside its icon (as iOS does on its side), so the short map keeps more of its height. The
 * one rule for the app and the web.
 */
export const MOBILE_TAB_BAR_HEIGHT = { tall: 64, short: sizes.minTapTarget } as const;

/** Motion (the 2026-11-26 brief, 4.4, in git history of docs/UI_REDESIGN.md). Under prefers-reduced-motion: no transforms, instant. */
export const motion = {
  /** Hover and press, in ms. */
  fast: 120,
  /** Dialogs and menus, in ms. */
  base: 200,
  /** Half of a Skeleton's pulse (Tailwind's animate-pulse: 2 s to half opacity and back), in ms. */
  pulse: 1000,
  easing: 'ease-out',
} as const;
