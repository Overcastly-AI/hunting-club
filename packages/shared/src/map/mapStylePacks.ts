// The club's map packs in a MapLibre style (mapStyle.ts): each pack's archive as a raster source
// right above the base, and its extracts of our hosted archives (the contours, public land) read
// from the phone where the pack covers the map, so those overlays draw there with no signal.

import type { BasemapPalette } from '@huntclub/design/basemaps';
import type { MapDraw } from './mapLayers';
import { TILE_SERVICES, tileZoomOf, USGS_TILE_SIZE, type Bounds } from '../tiles/maps';
import {
  type MapStyleLayer,
  type MapStyleSource,
  type PartContext,
  type PartLayers,
  clubPackSourceId,
  sourceSpec,
} from './mapStyleKit';
import { imageryPaint } from './mapStyleGround';
import { partLayers } from './mapStyleOverlays';
import type { ArchiveServiceId } from '../tiles/tileHost';

/** The club's map packs (none without any), their sources added to `sources`. */
export function packLayers(
  palette: BasemapPalette,
  clubPacks: readonly MapStyleSource[] | undefined,
  sources: Record<string, MapStyleSource>,
  opacity = 1,
): MapStyleLayer[] {
  return (clubPacks ?? []).map((pack, i) => {
    const id = clubPackSourceId(i);
    sources[id] = pack;
    return { id, type: 'raster', source: id, paint: imageryPaint(palette, opacity) };
  });
}

/** Where a club map pack covers and how deep (the pack record, or what the phone saved of it). */
export type ClubPackExtent = {
  readonly bounds: Bounds;
  readonly minZoom: number;
  readonly maxZoom: number;
};

/**
 * A club map pack as a raster source: `at` is how this surface reads the archive (the app: the
 * file, `url: pmtiles://file...`; the web: its own pmtiles protocol over same-origin range
 * reads, `tiles`). Drawn only within its bounds and zooms, credited as its basemap is. The pack's
 * zooms are map zooms; the source's are the tile zooms its archive holds (`tileZoomOf`), so
 * MapLibre asks only for tiles the pack has: none above them, and overzooms past the deepest.
 */
export const clubPackSource = (
  pack: ClubPackExtent,
  at: { url: string } | { tiles: string[] },
  attribution: string,
): MapStyleSource => ({
  type: 'raster',
  ...at,
  tileSize: USGS_TILE_SIZE,
  minzoom: tileZoomOf(pack.minZoom),
  maxzoom: tileZoomOf(pack.maxZoom),
  bounds: [...pack.bounds],
  attribution,
});

/** A club pack's extract of one hosted archive in a style: the service it stands in for, its source. */
export type PackExtractLayer = {
  readonly service: ArchiveServiceId;
  readonly source: MapStyleSource;
};

/** Source id of the `index`th club pack extract in a style. */
export const PACK_EXTRACT_SOURCE = 'club-pack-extract';
const packExtractSourceId = (index: number) => `${PACK_EXTRACT_SOURCE}-${index + 1}`;

/** Between a layer's own id and its extract source's, in the id of its copy over that extract. */
const EXTRACT_LAYER_SEPARATOR = '@';

/** A layer's id in the style catalog, its copy over a pack extract (`layer@extract`) included. */
export const catalogLayerId = (id: string): string => id.split(EXTRACT_LAYER_SEPARATOR)[0]!;

/**
 * A club pack's extract of a hosted archive (`service`), read from `url` (the app: the saved
 * file): the archive's own source, held to the pack's bounds and to the zooms the builder cut
 * (the pack's, within the archive's; 512 px vector tiles: map zoom = tile zoom), so MapLibre asks
 * it only for tiles it has, and overzooms past the deepest.
 */
export function packExtractSource(
  pack: ClubPackExtent,
  service: ArchiveServiceId,
  url: string,
): MapStyleSource {
  const tiles = TILE_SERVICES[service];
  return {
    ...sourceSpec(tiles, null),
    url: `pmtiles://${url}`,
    minzoom: Math.max(tiles.minTileZoom, pack.minZoom),
    maxzoom: Math.min(tiles.maxTileZoom, pack.maxZoom),
    bounds: [...pack.bounds],
  };
}

/** Whether a layer is drawn again from a pack extract: its lines and names, never a fill. */
const isCopied = (layer: MapStyleLayer) => layer.type !== 'fill';

/**
 * A part's layers (`own`) and, over them, its lines and names again read from each club pack
 * extract of a service the part draws, their sources added to `sources`: where a pack covers the
 * map, the contours and public land's edges draw from the phone, with no signal too. Where the
 * live archive also loads, a copy draws the same line on the same line, which looks the same. A
 * fill is never copied (`isCopied`): public land's wash is see-through, and two of it would
 * darken the pack's whole box, its edge a rectangle on the map, so the wash comes from the live
 * archive alone.
 */
export function withPackExtracts(
  draw: MapDraw,
  ctx: PartContext,
  own: PartLayers,
  extracts: readonly PackExtractLayer[] | undefined,
  sources: Record<string, MapStyleSource>,
): PartLayers {
  const copies = (extracts ?? []).map((extract, i) => {
    const id = packExtractSourceId(i);
    const read = partLayers(draw, {
      ...ctx,
      source: (service) => (service === extract.service ? id : ctx.source(service)),
    });
    const copy = (layers: MapStyleLayer[]) =>
      layers
        .filter((l) => l.source === id && isCopied(l))
        .map((l) => ({ ...l, id: `${l.id}${EXTRACT_LAYER_SEPARATOR}${id}` }));
    const layers = { under: copy(read.under), names: copy(read.names) };
    if (layers.under.length + layers.names.length > 0) sources[id] = extract.source;
    return layers;
  });
  return {
    under: [...own.under, ...copies.flatMap((c) => c.under)],
    names: [...own.names, ...copies.flatMap((c) => c.names)],
  };
}
