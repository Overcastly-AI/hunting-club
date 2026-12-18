// The overlay parts of a MapLibre style (mapStyle.ts): contours and public land, and each drawn
// part's layers.

import { PUBLIC_LAND_CLASSES, publicLand } from '@huntclub/design/publicLand';
import { basemapText } from '@huntclub/design/basemaps';
import { type MapDraw, OPACITY_STEP_VALUES, OVERLAY_LAYERS } from './mapLayers';
import { CONTOURS } from './contours';
import { PUBLIC_LAND, PUBLIC_LAND_FIELDS, PUBLIC_LAND_MANAGERS } from './publicLand';

import {
  CONTOUR_LAYERS,
  FONT,
  type MapStyleLayer,
  PUBLIC_LAND_LAYERS,
  type PartContext,
  type PartLayers,
  curve,
  lineName,
  textPaint,
} from './mapStyleKit';
import { hillshadePart, paperPart, rasterPart, waterPart } from './mapStyleGround';
import { labelsPart, roadsPart } from './mapStyleRoads';

/** A contour's label: its elevation in feet with the foot mark, 2,200'. */
const contourLabel = [
  'concat',
  ['number-format', ['get', CONTOURS.field], { locale: 'en-US' }],
  "'",
];

/** The map zoom from which the index lines are labelled (below it they crowd the names). */
export const CONTOUR_LABEL_ZOOM = 12;

/** Whether a line's elevation is a multiple of `ft`. */
const everyFt = (ft: number) => ['==', ['%', ['get', CONTOURS.field], ft], 0];

/**
 * The pre-built contours (contours.ts CONTOURS): 400 ft index lines below zoom 12 (`wideZoom`),
 * 200 ft index lines from there, the 40 ft minor lines from
 * map zoom 13 (`minorZoom`), then 20 ft and 100 ft from map zoom 15, each band its own layers
 * (`CONTOUR_LAYERS`), and the index lines labelled in feet (2,200') from zoom 12. One definition
 * for every style that draws contours (Hybrid, Topo, Night Scout, Red light; the app's and the
 * web's). The minor lines are left out while tilted (TILT_HIDDEN_LAYERS).
 */
function vectorContours(ctx: PartContext, opacity: number): PartLayers {
  const { far, close } = CONTOURS.intervals;
  return {
    under: [...contourLines(ctx, opacity, false, far), ...contourLines(ctx, opacity, true, close)],
    names: [
      contourLabels(ctx, opacity, false, far, CONTOUR_LABEL_ZOOM),
      contourLabels(ctx, opacity, true, close, CONTOURS.closeZoom),
    ],
  };
}

/** The zooms of one band: close in from `closeZoom`, else up to it (minor lines from `minorZoom`). */
const contourZooms = (closeIn: boolean, minor: boolean) =>
  closeIn
    ? { minzoom: CONTOURS.closeZoom }
    : { ...(minor ? { minzoom: CONTOURS.minorZoom } : {}), maxzoom: CONTOURS.closeZoom };

/** One contour line layer. */
function contourLine(
  ctx: PartContext,
  opacity: number,
  line: {
    id: string;
    closeIn: boolean;
    minor: boolean;
    filter: unknown[];
    color: string;
    width: unknown;
  },
): MapStyleLayer {
  return {
    id: line.id,
    type: 'line',
    source: ctx.source('contours'),
    'source-layer': CONTOURS.sourceLayer,
    ...contourZooms(line.closeIn, line.minor),
    filter: line.filter,
    layout: { 'line-join': 'round' },
    paint: { 'line-color': line.color, 'line-width': line.width, 'line-opacity': opacity },
  };
}

/** A band's minor and index lines. */
function contourLines(
  ctx: PartContext,
  opacity: number,
  closeIn: boolean,
  step: { minor: number; index: number },
): MapStyleLayer[] {
  const { contour } = ctx.palette;
  const { wide } = CONTOURS.intervals;
  return [
    contourLine(ctx, opacity, {
      id: closeIn ? CONTOUR_LAYERS.minorClose : CONTOUR_LAYERS.minor,
      closeIn,
      minor: true,
      filter: ['all', everyFt(step.minor), ['!', everyFt(step.index)]],
      color: contour.minor,
      width: curve([12, 0.5], [16, 1]),
    }),
    contourLine(ctx, opacity, {
      id: closeIn ? CONTOUR_LAYERS.indexClose : CONTOUR_LAYERS.index,
      closeIn,
      minor: false,
      filter: closeIn
        ? everyFt(step.index)
        : ['step', ['zoom'], everyFt(wide.index), CONTOURS.wideZoom, everyFt(step.index)],
      color: contour.index,
      width: curve([12, 1], [16, 1.8]),
    }),
  ];
}

/** A band's index line labels, in feet. */
function contourLabels(
  ctx: PartContext,
  opacity: number,
  closeIn: boolean,
  step: { index: number },
  minzoom: number,
): MapStyleLayer {
  return {
    id: closeIn ? CONTOUR_LAYERS.labelClose : CONTOUR_LAYERS.label,
    type: 'symbol',
    source: ctx.source('contours'),
    'source-layer': CONTOURS.sourceLayer,
    minzoom,
    ...(closeIn ? {} : { maxzoom: CONTOURS.closeZoom }),
    filter: everyFt(step.index),
    layout: {
      ...lineName(basemapText.min, FONT.regular),
      'text-field': contourLabel,
    },
    paint: textPaint(ctx.palette, opacity, ctx.palette.contour.label),
  };
}

/**
 * A parcel's colour: its class's (@huntclub/design publicLand) by its PAD-US manager type
 * (publicLand.ts PUBLIC_LAND_MANAGERS, the legend's own classes), `other` for any type not listed.
 */
export const PUBLIC_LAND_COLOR: unknown[] = [
  'match',
  ['get', PUBLIC_LAND_FIELDS.managerType],
  ...PUBLIC_LAND_CLASSES.flatMap((id) => {
    const types = PUBLIC_LAND_MANAGERS[id].managerTypes;
    return types.length ? [[...types], publicLand.colors[id]] : [];
  }),
  publicLand.colors.other,
];

/** The opacity public land is drawn at by default (its Layers row's default step). */
const PUBLIC_LAND_DEFAULT_OPACITY =
  OPACITY_STEP_VALUES[OVERLAY_LAYERS.publicLand.defaultOpacity ?? 'full'];

/**
 * PAD-US public land from our archive (publicLand.ts): each fee parcel filled in its class's
 * colour as a light wash (`publicLand.fillOpacity` at the default step), the aerial showing
 * through, and edged crisp and whole in the colour where public ground meets private. Low dims
 * both; Full strengthens the wash, the edge already whole.
 */
function publicLandPart(ctx: PartContext, opacity: number): PartLayers {
  const source = ctx.source('publicLand');
  const sourceLayer = PUBLIC_LAND.sourceLayer;
  const strength = opacity / PUBLIC_LAND_DEFAULT_OPACITY;
  return {
    under: [
      {
        id: PUBLIC_LAND_LAYERS.fill,
        type: 'fill',
        source,
        'source-layer': sourceLayer,
        paint: {
          'fill-color': PUBLIC_LAND_COLOR,
          'fill-opacity': publicLand.fillOpacity * strength,
        },
      },
      {
        id: PUBLIC_LAND_LAYERS.edge,
        type: 'line',
        source,
        'source-layer': sourceLayer,
        layout: { 'line-join': 'round' },
        paint: {
          'line-color': PUBLIC_LAND_COLOR,
          'line-width': publicLand.edgeWidth,
          'line-opacity': Math.min(1, strength),
        },
      },
    ],
    names: [],
  };
}

/** One part's layers. */
export function partLayers(draw: MapDraw, ctx: PartContext): PartLayers {
  switch (draw.part) {
    case 'imagery':
      return rasterPart('imagery', 'aerial', ctx, draw.opacity);
    case 'paper':
      return paperPart(ctx);
    case 'publicLand':
      return publicLandPart(ctx, draw.opacity);
    case 'hillshade':
      return hillshadePart(ctx, draw.opacity);
    case 'water':
      return waterPart(ctx, draw.opacity);
    case 'contours':
      return vectorContours(ctx, draw.opacity);
    case 'roads':
      return roadsPart(ctx, draw.opacity);
    case 'labels':
      return labelsPart(ctx, draw.opacity);
  }
}
