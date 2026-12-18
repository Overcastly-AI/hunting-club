// The ground parts of a MapLibre style (mapStyle.ts): the imagery or paper base, the terrain
// shading and the water.

import { basemapPalettes, basemapText, type BasemapPalette } from '@huntclub/design/basemaps';
import type { TileServiceId } from '../tiles/maps';

import {
  FONT,
  type MapStyleLayer,
  NAME,
  type PartContext,
  type PartLayers,
  curve,
  inClass,
  lineName,
  none,
  notTunnel,
  rgba,
  textPaint,
} from './mapStyleKit';

/**
 * Raster paint for imagery (the aerial, a club pack): red light's grey under its veil, a dark
 * style's night picture of its pack (`palette.pack`: Night Scout), else the aerial's lift.
 */
export function imageryPaint(palette: BasemapPalette, opacity: number): Record<string, unknown> {
  const { veil, pack } = palette;
  const lift = basemapPalettes.hybrid.imagery;
  return {
    ...(opacity < 1 ? { 'raster-opacity': opacity } : {}),
    ...(veil
      ? { 'raster-saturation': veil.saturation, 'raster-brightness-max': veil.brightnessMax }
      : pack
        ? {
            'raster-brightness-min': pack.brightnessMin,
            'raster-brightness-max': pack.brightnessMax,
            'raster-hue-rotate': pack.hueRotate,
            'raster-saturation': pack.saturation,
          }
        : { 'raster-contrast': lift.contrast, 'raster-saturation': lift.saturation }),
  };
}

/** A USGS raster (the aerial) at an opacity. */
export function rasterPart(
  id: string,
  service: TileServiceId,
  ctx: PartContext,
  opacity: number,
): PartLayers {
  return {
    under: [
      {
        id,
        type: 'raster',
        source: ctx.source(service),
        paint: imageryPaint(ctx.palette, opacity),
      },
    ],
    names: [],
  };
}

/**
 * The national and state forests OpenMapTiles' `park` layer holds: the paper's timber where
 * OpenStreetMap maps the forest's edge but not its woods (Talladega National Forest at Cheaha
 * has no wood in `landcover`), under the mapped grass and fields. Timber, not public land: the
 * edge is a hint (`labels-park-edge`), PAD-US is the public land layer.
 */
export const FOREST_PARK_CLASSES = ['national_forest', 'state_forest', 'forest_reserve', 'forest'];

/** The paper's timber and grass (OpenMapTiles `landcover`, and its `park` forests). */
export function paperPart(ctx: PartContext): PartLayers {
  const cover = ctx.palette.cover;
  if (!cover) return none;
  const source = ctx.source('vectors');
  const fill = (
    id: string,
    layer: 'landcover' | 'park',
    classes: string[],
    color: string,
  ): MapStyleLayer => ({
    id,
    type: 'fill',
    source,
    'source-layer': layer,
    filter: inClass(...classes),
    paint: { 'fill-color': color, 'fill-opacity': cover.opacity },
  });
  return {
    under: [
      fill('paper-forest', 'park', FOREST_PARK_CLASSES, cover.wood),
      fill('paper-grass', 'landcover', ['grass', 'farmland', 'wetland'], cover.grass),
      fill('paper-wood', 'landcover', ['wood', 'forest'], cover.wood),
    ],
    names: [],
  };
}

/**
 * The elevation grain's source id: the elevation tiles again, read as a picture (`shade.grain`).
 * The same tiles as the hillshade's, so the same host and credit, and saved with them.
 */
export const GRAIN_SOURCE = 'terrain-grain';

/**
 * The shading from the elevation tiles, lit from the northwest; under it, where the palette has
 * one, the elevation grain: the Terrarium tiles drawn grey and faint, whose metre-by-metre bands
 * give flat ground a dim texture where the shading has nothing to show (Night Scout over flat
 * farmland, UI Director's re-review 2026-12-06).
 */
export function hillshadePart(ctx: PartContext, opacity: number): PartLayers {
  const { shade } = ctx.palette;
  const grain: MapStyleLayer[] = shade.grain
    ? [
        {
          id: 'hillshade-grain',
          type: 'raster',
          source: GRAIN_SOURCE,
          paint: { 'raster-opacity': shade.grain * opacity, 'raster-saturation': -1 },
        },
      ]
    : [];
  return {
    under: [
      ...grain,
      {
        id: 'hillshade',
        type: 'hillshade',
        source: ctx.source('dem'),
        paint: {
          'hillshade-illumination-direction': 315,
          'hillshade-exaggeration': shade.exaggeration * opacity,
          'hillshade-shadow-color': shade.shadow,
          'hillshade-highlight-color': rgba(shade.highlight, shade.highlightAlpha),
          'hillshade-accent-color': shade.accent,
        },
      },
    ],
    names: [],
  };
}

/** Lakes and ponds, rivers and creeks, and their names (OpenMapTiles `water`, `waterway`). */
export function waterPart(ctx: PartContext, opacity: number): PartLayers {
  return { under: waterLayers(ctx, opacity), names: waterNames(ctx, opacity) };
}

/** Lakes and ponds, rivers, and creeks from zoom 11. */
function waterLayers(ctx: PartContext, opacity: number): MapStyleLayer[] {
  const { water } = ctx.palette;
  const source = ctx.source('vectors');
  return [
    {
      id: 'water-fill',
      type: 'fill',
      source,
      'source-layer': 'water',
      filter: notTunnel,
      paint: { 'fill-color': water.fill, 'fill-opacity': 0.85 * opacity },
    },
    {
      id: 'water-river',
      type: 'line',
      source,
      'source-layer': 'waterway',
      filter: ['all', notTunnel, inClass('river', 'canal')],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': water.line,
        'line-width': curve([9, 1], [14, 2.5], [18, 6]),
        'line-opacity': opacity,
      },
    },
    {
      id: 'water-creek',
      type: 'line',
      source,
      'source-layer': 'waterway',
      minzoom: 11,
      filter: ['all', notTunnel, ['!', inClass('river', 'canal')]],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': water.line,
        'line-width': curve([11, 0.6], [14, 1.3], [18, 3]),
        'line-opacity': opacity,
      },
    },
  ];
}

/** Creek, river, lake and pond names. */
function waterNames(ctx: PartContext, opacity: number): MapStyleLayer[] {
  const { water } = ctx.palette;
  const source = ctx.source('vectors');
  return [
    {
      id: 'water-name-creek',
      type: 'symbol',
      source,
      'source-layer': 'waterway',
      minzoom: 13,
      layout: lineName(basemapText.min, FONT.italic),
      paint: textPaint(ctx.palette, opacity, water.label),
    },
    {
      id: 'water-name',
      type: 'symbol',
      source,
      'source-layer': 'water_name',
      minzoom: 12,
      layout: {
        'text-field': NAME,
        'text-font': FONT.italic,
        'text-size': basemapText.min,
        'text-max-width': 8,
      },
      paint: textPaint(ctx.palette, opacity, water.label),
    },
  ];
}
