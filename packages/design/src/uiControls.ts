// The web's and the app's controls (ui.ts): each one's size on desktop and on touch, the touch
// floor, and the media queries and CSS layers the ui CSS is written in.
import { COMPACT_MEDIA, DESKTOP_MEDIA, SHORT_MEDIA } from './cssTokens';
import { breakpoints, sizes } from './sizes';
import { both, r, type Responsive } from './uiResponsive';

/**
 * Drawn control sizes in px (redesign spec 3). The drawn box follows density; the hit area is
 * `sizes.minTapTarget` (48) on any touch input, added invisibly (the `hit` utility on the web,
 * `hitSlop` in the app), never by inflating the box.
 */
export const uiControl = {
  /** Button `sm`, `default`, `lg`. */
  controlSm: r(32, 36),
  control: r(36, 40),
  controlLg: r(40, 44),
  /** Button `icon` and `icon-sm` (square). */
  controlIcon: r(36, 40),
  controlIconSm: r(32, 36),
  /** Input and Select trigger. */
  field: r(36, 44),
  /** Tabs track and trigger. */
  tabs: r(36, 40),
  tabsTrigger: r(30, 34),
  badge: both(22),
  /** A Badge's icon. */
  badgeIcon: both(14),
  count: both(20),
  tableHead: both(36),
  /** A table row; stacked rows on touch. */
  tableRow: r(44, 48),
  /** A list row in a panel. */
  listRow: r(40, 48),
  sidebarItem: both(36),
  /** The sidebar, open and collapsed to its icon rail. */
  sidebar: both(240),
  sidebarRail: both(48),
  /** A one-column settings page's width at most (Club settings), in the page's gutters. */
  settingsColumn: both(640),
  /** The phone tab bar (above the safe area). */
  tabBar: both(56),
  /** Switch track and knob. */
  switchWidth: r(32, 40),
  switchHeight: r(18, 24),
  switchKnob: r(12, 18),
  /** Checkbox and radio. */
  check: r(16, 20),
  /** Avatar `default` and `sm` (round for a person, square for a club). */
  avatar: both(32),
  avatarSm: both(28),
  /** The map pill. */
  pill: r(36, 40),
  /**
   * A basemap's thumbnail in Layers (3 to a row in the 360 px popover and on a 375 px phone;
   * web/scripts/basemap-thumbs.ts draws them at 3x). Larger than the 72 x 48 first cut, so the
   * styles read apart at a glance (UI Director, 2026-12-06).
   */
  basemapThumbWidth: both(96),
  basemapThumbHeight: both(64),
  /** Lucide icons inside controls. */
  icon: r(16, 20),
  /** The touch hit area (owner rule). */
  hit: both(sizes.minTapTarget),
} as const satisfies Record<string, Responsive>;

export type UiControlName = keyof typeof uiControl;

/**
 * The web kit's controls drawn at least the touch hit area (`hit`, 48) on touch: every Button
 * size, a Tabs trigger, and an Input or Select, so a phone's Add stand, row Actions, Show more, a
 * tab or a field is a 48 px box you can see, not a 36 or 44 px one with an invisible margin (UI
 * review 2026-12-09; fields in its third round). Fixed here once, for the web kit's Button, Tabs,
 * Input and NativeSelect; the app's own controls keep their sizes and `hitSlop`.
 */
export const WEB_TOUCH_FLOOR_CONTROLS = [
  'controlSm',
  'control',
  'controlLg',
  'controlIcon',
  'controlIconSm',
  'tabsTrigger',
  'field',
] as const satisfies readonly UiControlName[];

/** A web kit control's drawn size in px at `at`: its `uiControl` size, floored at `hit` on touch. */
export function webControlSize(name: UiControlName, at: keyof Responsive): number {
  const size = uiControl[name][at];
  const floored = (WEB_TOUCH_FLOOR_CONTROLS as readonly UiControlName[]).includes(name);
  return at === 'touch' && floored ? Math.max(size, uiControl.hit.touch) : size;
}

/** The Checkbox tick's stroke (heavier than the icons' so it reads at 12 to 16 px). */
export const UI_CHECK_STROKE = 2.5;

/** Desktop sizes apply at >= 1024 with a fine pointer; anything else is touch (redesign spec 3). */
export const TOUCH_MEDIA = `(max-width: ${breakpoints.desktop - 1}px), (pointer: coarse)`;

/**
 * A primary pointer that hovers (a mouse or trackpad): the only one whose hover opens a tooltip.
 * A phone matches neither part, so WebKit's hover left behind by a tap opens nothing.
 */
export const HOVER_POINTER_MEDIA = '(hover: hover) and (pointer: fine)';

/**
 * The admin shell's two layouts (redesign spec 6.1, 6.2): the bottom tab bar on a phone held
 * either way (narrower than the tablet width, or a short window: a phone on its side), and the
 * sidebar everywhere else (collapsed to its icon rail by default below the desktop width).
 * SIDEBAR_MEDIA is exactly the rest; on the web it is the `docked:` variant.
 */
export const TAB_BAR_MEDIA = `${COMPACT_MEDIA}, ${SHORT_MEDIA}`;
export const SIDEBAR_MEDIA = `${DESKTOP_MEDIA}, (min-width: ${breakpoints.tablet}px) and (min-height: ${breakpoints.shortHeight}px)`;

/** Cascade layers, lowest first: Tailwind's theme and preflight, the web's base, then the kit. */
export const CSS_LAYERS = ['theme', 'base', 'components', 'utilities'] as const;
export const CSS_LAYER_ORDER = `@layer ${CSS_LAYERS.join(', ')};`;

/** A stylesheet wrapped in one cascade layer, after the layer order (so file order never matters). */
export const layerCss = (layer: (typeof CSS_LAYERS)[number], css: string) =>
  `${CSS_LAYER_ORDER}\n@layer ${layer} {\n${css}\n}\n`;
