/**
 * The Overcastly mark (Design-approved topo, 2026-12-11): topographic contours with your party's
 * positions. The contours of one elongated, tilted ridge bunch together on the upper right like a
 * steep slope, and the party's three radios sit on them. Orange
 * (BLAZE) is you, at the steep edge; the two light dots are the rest of the party at other
 * elevations. One source for the app icon and splash (APP_ICONS), the favicons, the 180 home
 * screen icon, the header marks and the site's logo and Open Graph cards: every rendering comes
 * from these shapes and the tokens below.
 *
 * Masters by size (Design's spec): `master` (4 contours) at 88 px and up; `small` (3 heavier
 * contours) at 87 px and below (the 29 and 40 pt icon sizes, headers); `favicon32` (2 contours and
 * you) and `favicon16` (1 ring and you) for browser tabs.
 */
import type { LogoMarkOptions } from './logoMark.ts';
import { LOGO_SMALL_MAX_PX, SPLASH_COLORS } from './logoShape.ts';
export * from './logoShape.ts';
export * from './logoMark.ts';

/**
 * The app's icon and splash PNGs (app/assets), all rendered from the mark by
 * `npm run icons -w @huntclub/design`; a test keeps the committed files in sync.
 * Sizes are the ones app.config.ts uses.
 */
export const APP_ICONS = [
  // iOS and the Android legacy icon: full-bleed plate, the OS applies its mask.
  { file: 'icon.png', size: 1024, mark: { background: 'square' } },
  // Android adaptive icon: the glyph inside the safe zone, over a plain plate layer.
  { file: 'android-icon-foreground.png', size: 512, mark: { background: 'none', padding: 16 } },
  { file: 'android-icon-background.png', size: 512, mark: { background: 'square', glyph: false } },
  {
    file: 'android-icon-monochrome.png',
    size: 432,
    mark: { background: 'none', padding: 16, monochrome: true },
  },
  // Splash: the dim glyph (SPLASH_COLORS) on the splash background color (app.config.ts).
  {
    file: 'splash-icon.png',
    size: 1024,
    mark: {
      background: 'none',
      padding: 4,
      line: SPLASH_COLORS.splashLine,
      you: SPLASH_COLORS.splashYou,
    },
  },
  { file: 'favicon.png', size: 48, mark: { variant: 'small' } },
] as const satisfies readonly { file: string; size: number; mark: LogoMarkOptions }[];

/**
 * The iOS app icon slots ("All Sizes", phone and tablet): [points, scale]. Each is drawn at its own
 * pixel size from its own master (logoVariantFor), so the 29 and 40 pt Settings, Spotlight and
 * notification sizes use the small master, never a downscale of the 1024 one. The app's config
 * plugin (app/plugins/withAppIconSizes.js) puts them in the asset catalog.
 */
export const IOS_ICON_SLOTS = [
  [20, 2],
  [20, 3],
  [29, 2],
  [29, 3],
  [38, 2],
  [38, 3],
  [40, 2],
  [40, 3],
  [60, 2],
  [60, 3],
  [64, 2],
  [64, 3],
  [68, 2],
  [76, 2],
  [83.5, 2],
] as const;
export const iosSlotPx = ([points, scale]: readonly [number, number]) => Math.round(points * scale);
/** Every pixel size the slots need, once each. */
export const IOS_ICON_SIZES = [...new Set(IOS_ICON_SLOTS.map(iosSlotPx))].sort((a, b) => a - b);
/** Where the per-size icons are, under app/assets. */
export const IOS_ICON_DIR = 'ios-icon';
export const iosIconFile = (size: number) => `icon-${size}.png`;

/**
 * Android's adaptive icon foreground at the densities whose launcher icon (48 dp) is 87 px or
 * less: mdpi and hdpi get the small master; xhdpi and up keep the 1024 master's foreground. The
 * layer is 108 dp; the glyph sits in its safe zone as in APP_ICONS' foreground.
 */
const ANDROID_DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 } as const;
export const ANDROID_SMALL_FOREGROUNDS = Object.entries(ANDROID_DENSITIES)
  .filter(([, factor]) => 48 * factor <= LOGO_SMALL_MAX_PX)
  .map(([density, factor]) => ({
    density,
    size: 108 * factor,
    file: `foreground-${density}.png`,
    mark: { variant: 'small', background: 'none', padding: 16 } as const satisfies LogoMarkOptions,
  }));
export const ANDROID_ICON_DIR = 'android-icon';

/** The SVG favicon's file name at the site root (the public site writes it from the mark). */
export const FAVICON_SVG = 'favicon.svg';
/** The SVG favicon's mark: tabs draw it at 16 to 32 px. */
export const FAVICON_SVG_MARK = { variant: 'favicon32' } as const satisfies LogoMarkOptions;

/**
 * The site's /favicon.ico (site/public, served as is): one image per size browsers and crawlers
 * ask for, each from its own master, packed into one ICO by the same icons script.
 */
export const FAVICON_ICO = {
  file: 'favicon.ico',
  images: [
    { size: 16, mark: { variant: 'favicon16' } },
    { size: 32, mark: { variant: 'favicon32' } },
    { size: 48, mark: { variant: 'small' } },
  ],
} as const satisfies {
  file: string;
  images: readonly { size: number; mark: LogoMarkOptions }[];
};

/** The home screen icon a phone saves for the site (site/public; iOS rounds the corners). */
export const APPLE_TOUCH_ICON = {
  file: 'apple-touch-icon.png',
  size: 180,
  mark: { background: 'square' },
} as const satisfies { file: string; size: number; mark: LogoMarkOptions };

/**
 * The favicon links every page's head carries (the club admin's and the public site's); the files
 * are served from the site root by the public site.
 */
export const FAVICON_LINKS = [
  { rel: 'icon', href: `/${FAVICON_ICO.file}`, sizes: '48x48' },
  { rel: 'icon', type: 'image/svg+xml', href: `/${FAVICON_SVG}` },
  {
    rel: 'apple-touch-icon',
    href: `/${APPLE_TOUCH_ICON.file}`,
    sizes: `${APPLE_TOUCH_ICON.size}x${APPLE_TOUCH_ICON.size}`,
  },
] as const;

/**
 * The header lockup (Design's spec): the bare mark beside the wordmark set in live Archivo text,
 * 800 weight at 82% width. The mark is 1.4x the wordmark's cap height, 0.35x its own height from
 * the word. CSS lengths in em of the wordmark's font size, from Archivo's cap height.
 */
/** The attribute that marks the lockup and its mark for the generated CSS (ui.ts). */
export const LOGO_ATTR = 'data-logo';

/**
 * The wordmark's weight (Design's brand spec), and only the wordmark's: the app's name in this
 * lockup on the web and in the app's first-run header (uiTextScale's `brand`, the app's static
 * Archivo-ExtraBold cut). Words stay at the three uiFontWeight weights.
 */
export const UI_BRAND_WEIGHT = 800;

/** Archivo's cap height (OS/2 sCapHeight 686 of 1000 units). */
export const ARCHIVO_CAP_HEIGHT = 0.686;
const em = (n: number) => `${Math.round(n * 1000) / 1000}em`;
export const LOGO_LOCKUP = {
  weight: UI_BRAND_WEIGHT,
  stretch: '82%',
  markHeight: em(1.4 * ARCHIVO_CAP_HEIGHT),
  gap: em(0.35 * 1.4 * ARCHIVO_CAP_HEIGHT),
} as const;
