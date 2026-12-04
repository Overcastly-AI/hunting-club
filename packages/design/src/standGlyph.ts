/**
 * Stand glyphs Lucide has no icon for, drawn as Lucide draws its own (a 24 px box, 2 px round
 * strokes), so the app (lucide-react-native) and the club admin (lucide-react) each make the same
 * icon from this one drawing with `createLucideIcon`. Named in `STAND_TYPE_ICON_NAMES`
 * (@huntclub/shared) like the Lucide icons beside it.
 */
export type GlyphNode = ['path', { d: string; key: string }];

/** Lucide's icon name for a glyph (its kebab case), as `createLucideIcon` takes it. */
export const LADDER_STAND_GLYPH_NAME = 'ladder-stand';

/**
 * A ladder stand, side on: the seat and its rail on a platform, over two splayed rails with two
 * rungs. Lucide's ArrowUpFromLine stood in for it and read as an upload button on the map (UI
 * review 2026-12-04).
 */
export const LADDER_STAND_GLYPH: GlyphNode[] = [
  ['path', { d: 'M8 7V3h8v4', key: 'seat' }],
  ['path', { d: 'M6 7h12', key: 'platform' }],
  ['path', { d: 'M9 7 7 21', key: 'left-rail' }],
  ['path', { d: 'm15 7 2 14', key: 'right-rail' }],
  ['path', { d: 'M8.3 11.7h7.4', key: 'top-rung' }],
  ['path', { d: 'M7.7 16.3h8.6', key: 'low-rung' }],
];
