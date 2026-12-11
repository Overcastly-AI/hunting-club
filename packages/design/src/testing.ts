// Test helpers for what is drawn over the map (@huntclub/design/testing): the grounds each map
// style shows under its chrome, and how its footer line reads on them. One source for the design,
// web and app tests (UI Director's review of #367, 2026-12-11: each theme was only ever paired
// with its own grounds, so a light plate on Night Scout went unseen).
import { basemapPalettes, type BasemapStyleId } from './basemaps.ts';
import { basemapSwatch, mapPlanColors, type MapPicture } from './colors.ts';
import { blendOver, contrastRatio } from './contrast.ts';
import { HUD_WORST_GROUND } from './theme.ts';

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
