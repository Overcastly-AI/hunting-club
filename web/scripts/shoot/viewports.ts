// The windows the shots are taken at, and the widths and themes a shot can be held to (`only`).
import {
  IPHONE_15_SCREEN,
  PHONE_VIEWPORTS,
  type PhoneViewport,
  breakpoints,
} from '@huntclub/design';
import { type Shot, THEMES, type Viewport } from './types';

/** My club's map, and Stands and zones' list beside the map, at the in-between width. */
const MAP_PAGES = ['#/club', '#/stands'] as const;
/** On a phone on its side the Stands page is two panes too (UAT 12-02: a 137 px map band). */
const LANDSCAPE_PAGES = MAP_PAGES;
export const VIEWPORTS: readonly Viewport[] = [
  { name: '1280', width: 1280, height: 860 },
  // The map-chrome review's in-between width.
  { name: '500', width: 500, height: 844, pages: MAP_PAGES },
  { name: '390', width: 390, height: 844 },
  // The iPhone audit (2026-11-28): CSS px of each phone's browser viewport.
  {
    name: 'iphone15-landscape',
    width: IPHONE_15_SCREEN.height,
    height: IPHONE_15_SCREEN.width,
    touch: true,
    pages: LANDSCAPE_PAGES,
  },
  { name: 'promax-landscape', width: 932, height: 430, touch: true, pages: LANDSCAPE_PAGES },
  // The same two on their side in Safari with its bars showing (PHONE_VIEWPORTS): the shortest maps.
  ...(
    [
      ['iphone15-safari-landscape', PHONE_VIEWPORTS.iphone15Landscape],
      ['promax-safari-landscape', PHONE_VIEWPORTS.proMaxLandscape],
    ] as const
  ).map(([name, { width, height }]) => ({
    name,
    width,
    height,
    touch: true,
    pages: LANDSCAPE_PAGES,
  })),
];
export const viewportsFor = (shot: Shot) =>
  shot.viewports ??
  VIEWPORTS.filter((v) => !v.pages || v.pages.includes(shot.hash)).filter(
    // The phones take every My club shot with no `only`, and those whose `only` names their width.
    (v) => !v.touch || !shot.only || shot.only.some(([w]) => w === v.width),
  );
/**
 * Whether `shot` is taken at `viewport` in `theme`: one its `only` names (default: every one), and
 * the default viewports' phones in the dark theme only.
 */
export const takenAt = (shot: Shot, viewport: Viewport, theme: keyof typeof THEMES) =>
  (!shot.only || shot.only.some(([w, t]) => w === viewport.width && t === theme)) &&
  !(viewport.touch && !shot.viewports && theme !== 'dark');
/** A phone's window size (PHONE_VIEWPORTS), as a viewport's. */
export const sizeOf = ({ width, height }: PhoneViewport) => ({ width, height });
/**
 * The shell and sign-in review (redesign 1b): a desktop with a mouse, a tablet, an SE upright
 * and a phone on its side, the last three with touch; every one in both themes.
 */
export const SHELL_VIEWPORTS: readonly Viewport[] = [
  { name: '1280', width: 1280, height: 800 },
  { name: '768', width: 768, height: 1024, touch: true },
  // The smallest current iPhone upright (PHONE_VIEWPORTS), its whole screen.
  { name: '375', ...sizeOf(PHONE_VIEWPORTS.sePortrait), touch: true },
  { name: '851x393', width: 851, height: 393, touch: true },
];
/**
 * My club (redesign 2a): a desktop with a mouse, a tablet, a phone upright, an SE upright (the
 * shortest upright map, with the editors' draw bar in its peek) and a phone on its side (the side
 * sheet), the last four with touch; every one in both themes.
 */
export const CLUB_VIEWPORTS: readonly Viewport[] = [
  SHELL_VIEWPORTS[0]!,
  SHELL_VIEWPORTS[1]!,
  { name: '390', width: 390, height: 844, touch: true },
  SHELL_VIEWPORTS[2]!,
  SHELL_VIEWPORTS[3]!,
];
/** The shell round a night map at the desktop and the smallest docked width (1024). */
export const NIGHT_SHELL_VIEWPORTS: readonly Viewport[] = [
  SHELL_VIEWPORTS[0]!,
  { name: '1024', width: 1024, height: 768 },
];

/**
 * Phones on their side from Grok Bot's UAT of 2026-12-11 (runs 209-215), with touch: the side
 * sheet beside the map, the footer line beside it.
 */
export const SIDE_CREDIT_VIEWPORTS: readonly Viewport[] = [
  { name: '667x375', width: 667, height: 375, touch: true },
  { name: '852x393', width: 852, height: 393, touch: true },
  { name: '734x343', width: 734, height: 343, touch: true },
];

/** The 3D shots: a 1280 desktop and a 390 phone, dark and daylight (the chrome and credit differ). */
export const TILT_VIEWPORTS: readonly Viewport[] = [VIEWPORTS[0]!, CLUB_VIEWPORTS[2]!];
export const TILT_ONLY = [
  [1280, 'dark'],
  [1280, 'light'],
  [390, 'dark'],
  [390, 'light'],
] as const;

/** Desktop windows the sign-in map pane is checked at (spec 6.3: the map shows from 1024 wide). */
export const SIGN_IN_MAP_VIEWPORTS: readonly Viewport[] = [
  { name: '1024', width: 1024, height: 768 },
  { name: '1280', width: 1280, height: 800 },
  { name: '1440', width: 1440, height: 900 },
  { name: '1920', width: 1920, height: 1080 },
];

/** The shell review's two phones, upright and on its side: the More sheet is in their tab bar. */
export const SHELL_PHONES = SHELL_VIEWPORTS.filter((v) => ['375', '851x393'].includes(v.name));

/**
 * States that only tablets and phones have (the sheet): CLUB_VIEWPORTS under the desktop width,
 * both themes (on its side the sheet is a side sheet).
 */
export const PHONES = CLUB_VIEWPORTS.filter((v) => v.width < breakpoints.desktop).flatMap((v) =>
  (Object.keys(THEMES) as (keyof typeof THEMES)[]).map((t) => [v.width, t] as const),
);

/** Extra states: desktop dark only, or that plus the phone in daylight. */
export const ONCE = [[1280, 'dark']] as const;
export const ONCE_EACH = [
  [1280, 'dark'],
  [390, 'light'],
] as const;

/** The footer's map-style shots: 1280 and the 375 SE, in both themes. */
export const FOOTER_DESKTOP = [
  [1280, 'dark'],
  [1280, 'light'],
] as const;
export const FOOTER_EACH = [...FOOTER_DESKTOP, [375, 'dark'], [375, 'light']] as const;

/** Leave club and Delete club (job A21): the desktop and the SE upright, both themes. */
export const CLUB_END_VIEWPORTS: readonly Viewport[] = [SHELL_VIEWPORTS[0]!, SHELL_VIEWPORTS[2]!];
