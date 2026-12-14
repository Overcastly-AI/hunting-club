// The roads and the names parts of a MapLibre style (mapStyle.ts).

import { basemapText } from '@huntclub/design/basemaps';

import {
  FONT,
  type MapStyleLayer,
  NAME,
  type PartContext,
  type PartLayers,
  curve,
  inClass,
  lineName,
  notTunnel,
  textPaint,
} from './mapStyleKit';

const MAJOR_CLASSES = ['motorway', 'trunk', 'primary', 'secondary'];
const MINOR_CLASSES = ['tertiary', 'minor', 'service', 'unclassified', 'residential'];
// Held thin through the hunting zooms, 14 and 15 (UI Director's re-review, 2026-12-06: Hybrid's
// roads read thick over the aerial), widening past them.
const MAJOR_WIDTH: [number, number][] = [
  [8, 1],
  [12, 2],
  [15, 3.2],
  [18, 10],
];
const MINOR_WIDTH: [number, number][] = [
  [11, 0.5],
  [15, 1.8],
  [18, 6],
];

/** A casing: the line's own stops, a px wider each side. */
const casing = (stops: [number, number][]) =>
  curve(...stops.map(([z, w]): [number, number] => [z, w + 2]));

/** Where a road part's lines are read from and how strongly they are drawn. */
type RoadDraw = { source: string; opacity: number };

/** One line of `transportation`'s classes, tunnels left out. */
const roadLine = (
  { source, opacity }: RoadDraw,
  id: string,
  classes: string[],
  color: string,
  width: unknown,
  extra: Partial<MapStyleLayer> = {},
): MapStyleLayer => ({
  id,
  type: 'line',
  source,
  'source-layer': 'transportation',
  filter: ['all', notTunnel, inClass(...classes)],
  layout: { 'line-cap': 'round', 'line-join': 'round' },
  ...extra,
  paint: {
    'line-color': color,
    'line-width': width,
    'line-opacity': opacity,
    ...(extra.paint ?? {}),
  },
});

/** A dashed track or path from `minzoom`. */
const dashedLine = (
  draw: RoadDraw,
  id: string,
  cls: string,
  color: string,
  minzoom: number,
  dash: number[],
) =>
  roadLine(draw, id, [cls], color, curve([minzoom, 1], [15, 1.8], [18, 3]), {
    minzoom,
    layout: { 'line-join': 'round' },
    paint: { 'line-dasharray': dash },
  });

/** Roads over their casings, tracks and trails dashed, and their names (`transportation`). */
export function roadsPart(ctx: PartContext, opacity: number): PartLayers {
  const { roads, trail } = ctx.palette;
  const source = ctx.source('vectors');
  const draw: RoadDraw = { source, opacity };
  return {
    under: [
      dashedLine(draw, 'roads-track', 'track', trail.track, 11, [3, 2]),
      dashedLine(draw, 'roads-path', 'path', trail.path, 12, [2, 1.6]),
      roadLine(draw, 'roads-minor-casing', MINOR_CLASSES, roads.minor.casing, casing(MINOR_WIDTH), {
        minzoom: 11,
      }),
      roadLine(draw, 'roads-minor', MINOR_CLASSES, roads.minor.line, curve(...MINOR_WIDTH), {
        minzoom: 11,
      }),
      roadLine(draw, 'roads-major-casing', MAJOR_CLASSES, roads.major.casing, casing(MAJOR_WIDTH)),
      roadLine(draw, 'roads-major', MAJOR_CLASSES, roads.major.line, curve(...MAJOR_WIDTH)),
    ],
    names: [
      {
        id: 'roads-name',
        type: 'symbol',
        source,
        'source-layer': 'transportation_name',
        minzoom: 13,
        filter: ['!', inClass('rail', 'transit', 'ferry')],
        layout: lineName(basemapText.min, FONT.bold),
        paint: textPaint(ctx.palette, opacity),
      },
    ],
  };
}

/** State and county lines, park and forest edges (a hint), and places, peaks and points. */
export function labelsPart(ctx: PartContext, opacity: number): PartLayers {
  return {
    under: labelLines(ctx, opacity),
    names: [...pointNames(ctx, opacity), placeNames(ctx, opacity)],
  };
}

/** Park and forest edges, and state and county lines. */
function labelLines(ctx: PartContext, opacity: number): MapStyleLayer[] {
  const { palette } = ctx;
  const source = ctx.source('vectors');
  return [
    {
      id: 'labels-park-edge',
      type: 'line',
      source,
      'source-layer': 'park',
      minzoom: 8,
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': palette.parkEdge,
        'line-width': curve([8, 1], [13, 1.6], [16, 2.4]),
        'line-opacity': 0.9 * opacity,
      },
    },
    {
      id: 'labels-boundary',
      type: 'line',
      source,
      'source-layer': 'boundary',
      filter: [
        'all',
        ['in', ['get', 'admin_level'], ['literal', [4, 6]]],
        ['!=', ['get', 'maritime'], 1],
      ],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': palette.boundary,
        'line-width': curve([5, 0.8], [12, 1.4], [16, 2]),
        'line-dasharray': [3, 2],
        'line-opacity': 0.8 * opacity,
      },
    },
  ];
}

/** A peak's name, and its height in feet under it where the tiles have one. */
const PEAK_TEXT = [
  'case',
  ['has', 'ele_ft'],
  [
    'format',
    NAME,
    {},
    '\n',
    {},
    ['concat', ['number-format', ['get', 'ele_ft'], { locale: 'en-US' }], "'"],
    {},
  ],
  NAME,
];

/** Points of interest and peaks. */
function pointNames(ctx: PartContext, opacity: number): MapStyleLayer[] {
  const { palette } = ctx;
  const source = ctx.source('vectors');
  return [
    {
      id: 'labels-poi',
      type: 'symbol',
      source,
      'source-layer': 'poi',
      minzoom: 13,
      filter: ['<=', ['get', 'rank'], ['step', ['zoom'], 3, 14, 12, 15, 30]],
      layout: {
        'text-field': NAME,
        'text-font': FONT.regular,
        'text-size': basemapText.min,
        'text-max-width': 8,
      },
      paint: textPaint(palette, opacity),
    },
    {
      id: 'labels-peak',
      type: 'symbol',
      source,
      'source-layer': 'mountain_peak',
      minzoom: 11,
      layout: {
        'text-field': PEAK_TEXT,
        'text-font': FONT.regular,
        'text-size': basemapText.min,
        'text-max-width': 8,
      },
      paint: textPaint(palette, opacity),
    },
  ];
}

/** States, towns and other places, cities and towns larger. */
function placeNames(ctx: PartContext, opacity: number): MapStyleLayer {
  const placeSize = [
    'match',
    ['get', 'class'],
    'city',
    basemapText.city,
    'town',
    basemapText.town,
    basemapText.min,
  ];
  return {
    id: 'labels-place',
    type: 'symbol',
    source: ctx.source('vectors'),
    'source-layer': 'place',
    filter: inClass(
      'state',
      'city',
      'town',
      'village',
      'hamlet',
      'suburb',
      'locality',
      'isolated_dwelling',
    ),
    layout: {
      'text-field': NAME,
      'text-font': FONT.bold,
      'text-size': placeSize,
      'text-max-width': 8,
    },
    paint: textPaint(ctx.palette, opacity),
  };
}
