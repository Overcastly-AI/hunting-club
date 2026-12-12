// The small CSS names the web surfaces share (rem, the media queries, the safe area, the map
// style's attribute): on their own, apart from css.ts's generated stylesheets, so a page's
// first render reads them without the map chrome and palettes css.ts builds from.
import { breakpoints, SHORT_WINDOW } from './sizes';

/** Browser default root size: type is set in rem so it follows the reader's text-size setting. */
export const ROOT_FONT_PX = 16;
export const rem = (px: number) => `${px / ROOT_FONT_PX}rem`;

/** `surfaceRaised` → `surface-raised`, `surface0` → `surface-0`, `title1` → `title-1`. */
export const kebab = (name: string) => name.replace(/[A-Z]|\d+/g, (c) => `-${c.toLowerCase()}`);

/** Desktop width and wider (the admin's two-pane layouts). */
export const DESKTOP_MEDIA = `(min-width: ${breakpoints.desktop}px)`;

/** Below this width the compact type sizes apply (phones). */
export const COMPACT_MEDIA = `(max-width: ${breakpoints.tablet - 1}px)`;

/** The reader asked for less motion: animations land at once (the map's 3D tilt too). */
export const REDUCED_MOTION_MEDIA = '(prefers-reduced-motion: reduce)';

/** Under desktop width and shorter than a tablet: a phone on its side (`SHORT_WINDOW`). */
export const SHORT_MEDIA = `(max-width: ${SHORT_WINDOW.maxWidth}px) and (max-height: ${SHORT_WINDOW.maxHeight}px)`;

/** A phone held either way: narrower than `breakpoints.phone`, or on its side (SHORT_MEDIA). */
export const PHONE_MEDIA = `(max-width: ${breakpoints.phone - 1}px), ${SHORT_MEDIA}`;

/**
 * The iPhone's notch, rounded corners and home indicator, for CSS: what each edge of a web page
 * keeps clear once the viewport is viewport-fit=cover (VIEWPORT_META, @huntclub/shared); 0 on
 * screens without them. The club admin and the public site both pad with these.
 */
export const SAFE_AREA = {
  top: 'env(safe-area-inset-top, 0px)',
  right: 'env(safe-area-inset-right, 0px)',
  bottom: 'env(safe-area-inset-bottom, 0px)',
  left: 'env(safe-area-inset-left, 0px)',
} as const;

/** On a map's box: the style it draws (`BasemapStyleId`), so its ground shows in that style's colour. */
export const MAP_STYLE_ATTRIBUTE = 'data-map-style';
