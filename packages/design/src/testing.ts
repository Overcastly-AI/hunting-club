// Test helpers for what is drawn over the map (@huntclub/design/testing): the grounds each map
// style shows under its chrome, and how its footer line reads on them. One source for the design,
// web and app tests (UI Director's review of #367, 2026-12-11: each theme was only ever paired
// with its own grounds, so a light plate on Night Scout went unseen).
import { basemapPalettes, type BasemapStyleId } from './basemaps.ts';
import { basemapSwatch, mapPlanColors, type MapPicture } from './colors.ts';
import { blendOver, contrastRatio, rgbChannels } from './contrast.ts';
import { HUD_WORST_GROUND, type Theme, type ThemeColorToken } from './theme.ts';

/** USGS Topo's paper and its tint for wooded land: the lightest grounds a map mark crosses. */
export const TOPO_GROUNDS = ['#FFFFFF', '#F4F2EC', '#D3E9C8'];
/** The darkest: the aerial's fields, timber and water, and black imagery. */
export const DARK_GROUNDS = [
  basemapSwatch.field,
  mapPlanColors.mapGround,
  basemapSwatch.water,
  '#000000',
];

/** A `#RRGGBBAA` colour (an effect, a picture's backing) as seen over `ground`. */
export const over = (rgba: string, ground: string) =>
  blendOver(rgba.slice(0, 7), ground, parseInt(rgba.slice(7, 9), 16) / 255);

/** Whether a `#RRGGBB` colour reads as dark: nearer black than white. */
export const isDark = (hex: string) =>
  contrastRatio(hex, '#FFFFFF') > contrastRatio(hex, '#000000');

/**
 * Every ground a style shows under the map's chrome: its paper, its names' halo, its timber,
 * water and roads; on the aerial anything from snow to black timber; on Topo's paper the club's
 * USGS pack; in red light its dimmed imagery under the veil. (A name's own glyphs are strokes
 * under the footer's words, which keep their halo: the words on their halo are held apart.)
 */
export function styleGrounds(style: BasemapStyleId): string[] {
  const palette = basemapPalettes[style];
  return [
    palette.ground,
    palette.label.halo,
    palette.water.fill,
    palette.roads.major.line,
    palette.roads.minor.line,
    ...(palette.cover ? [palette.cover.wood, palette.cover.grass] : []),
    ...(palette.imagery ? [...TOPO_GROUNDS, ...DARK_GROUNDS] : []),
    ...(palette.light ? TOPO_GROUNDS : []),
    ...(palette.veil ? [HUD_WORST_GROUND.red] : []),
  ];
}

/** The footer's colours as drawn: its words, their halo and the translucent backing. */
export type FooterColors = Pick<MapPicture, 'text' | 'halo' | 'backing'>;

/** The footer's words' worst contrast on its backing over every ground of `style`. */
export const footerContrast = (footer: FooterColors, style: BasemapStyleId) =>
  Math.min(
    ...styleGrounds(style).map((ground) =>
      contrastRatio(footer.text, over(footer.backing, ground)),
    ),
  );

/** A word on the map as drawn: its ink and its halo (a stand's, zone's or property's name). */
export type WordColors = Pick<MapPicture, 'text' | 'halo'>;

/**
 * Whether a word on the map matches its style: on a dark style (the aerial, Night Scout, Red
 * light) light ink on a dark halo, on light paper (Topo) dark ink on a light one.
 */
export const wordMatchesStyle = (word: WordColors, style: BasemapStyleId) => {
  const dark = !basemapPalettes[style].light;
  return isDark(word.halo) === dark && isDark(word.text) === !dark;
};

/** Whether the footer matches its style: its words, and a backing as dark or light as their halo. */
export const footerMatchesStyle = (footer: FooterColors, style: BasemapStyleId) =>
  wordMatchesStyle(footer, style) &&
  isDark(footer.backing.slice(0, 7)) === !basemapPalettes[style].light;

/**
 * The surfaces floating over a map (the icon stack, the pill and its card, the sheet, Layers, Map
 * data, a legend's head, a tooltip; colors.ts `surfaceTheme`) and beside it (the desktop's Today
 * panel and the phone's tab bar, on the canvas) in `theme` over `style`: the worst contrast of
 * their words (ink and second lines on the canvas, the plate, raised and pressed fills and on the
 * HUD over every ground of the style, the "need you" badge's words on its tint, a tooltip's words
 * on its fill) and of their icons, rings and edges (on the canvas, the plate and on the HUD over
 * those grounds). WCAG AA wants 4.5 and 3.
 */
export function floatingContrast(
  theme: Theme,
  style: BasemapStyleId,
): { text: number; icon: number } {
  const c = theme.colors;
  const hud = styleGrounds(style).map((ground) => over(theme.effects.hud, ground));
  const worst = (fore: readonly ThemeColorToken[], backs: readonly string[]) =>
    Math.min(...fore.flatMap((f) => backs.map((b) => contrastRatio(c[f], b))));
  return {
    text: Math.min(
      worst(['text', 'textSecondary'], [c.canvas, c.plate, c.raised, c.pressed, ...hud]),
      contrastRatio(c.warning, c.warningTint),
      contrastRatio(c.onAccent, c.accent),
      // An icon button's tooltip (the icon stack's, hovered or focused).
      contrastRatio(c.onTooltip, c.tooltip),
    ),
    icon: worst(
      [
        'text',
        'textSecondary',
        'accentBorder',
        'borderControl',
        'warning',
        'alert',
        'wind',
        'fresh',
        'stale',
      ],
      [c.canvas, c.plate, c.raised, ...hud],
    ),
  };
}

/** Every colour written in a CSS value (`#RGB`, `#RRGGBB`, `#RRGGBBAA`, `rgb()`, `rgba()`) as `#RRGGBB`. */
export function colorsIn(value: string): string[] {
  const hex = [...value.matchAll(/#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b/gi)].map(([, h]) =>
    h!.length === 3 ? `#${[...h!].map((d) => d + d).join('')}` : `#${h!.slice(0, 6)}`,
  );
  const rgb = [...value.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/gi)].map(
    (m) =>
      `#${m
        .slice(1, 4)
        .map((n) => Number(n).toString(16).padStart(2, '0'))
        .join('')}`,
  );
  return [...hex, ...rgb].map((h) => h.toUpperCase());
}

/** A colour's hue in degrees (0 to 360) and its chroma (0 to 1). */
export function hueOf(hex: string): { hue: number; chroma: number } {
  const [r, g, b] = rgbChannels(hex);
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  if (chroma === 0) return { hue: 0, chroma };
  const sector =
    max === r
      ? ((g - b) / chroma + 6) % 6
      : max === g
        ? (b - r) / chroma + 2
        : (r - g) / chroma + 4;
  return { hue: sector * 60, chroma };
}

/** Near-white: every channel at least this share of full (a white slab, a light grey). */
const NEAR_WHITE = 0.7;
/** Below this chroma a colour is a grey or a black, of no hue. */
const GREY_CHROMA = 0.06;

/** Whether a colour is near-white: bright in every channel. */
export const isNearWhite = (hex: string) => Math.min(...rgbChannels(hex)) >= NEAR_WHITE;

/** Whether a colour is blue: a hue from cyan to violet. */
export const isBlue = (hex: string) => {
  const { hue, chroma } = hueOf(hex);
  return chroma >= GREY_CHROMA && hue >= 180 && hue < 300;
};

/**
 * Whether a colour keeps to red light's palette: a red or an amber (hue 345 to 45), or a grey dark
 * enough to read as black (a shadow, a casing). Nothing near-white, blue or green.
 */
export const isRedOrAmber = (hex: string) => {
  const { hue, chroma } = hueOf(hex);
  if (chroma < GREY_CHROMA) return Math.max(...rgbChannels(hex)) < 0.2;
  return hue >= 345 || hue <= 45;
};

/**
 * The colours in `values` (CSS values or hex) that would spoil night vision on red light's
 * surfaces: near-white, blue, or anything but a red, an amber or a black. Empty when they keep to it.
 */
export const offRedLight = (values: Iterable<string>) =>
  [...new Set([...values].flatMap(colorsIn))].filter(
    (hex) => isNearWhite(hex) || isBlue(hex) || !isRedOrAmber(hex),
  );
