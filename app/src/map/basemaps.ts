import type { StyleSpecification } from '@maplibre/maplibre-react-native';

import type { ThemeName } from '@huntclub/design';

// The map styles and the layer catalog live in @huntclub/shared (mapStyle.ts, mapLayers.ts),
// also drawn by the web admin's maplibre-gl.
import {
  ARCHIVE_SERVICES,
  BASEMAPS,
  baseOf,
  buildMapStyle,
  chooseBasemap,
  clubPackSource,
  DEFAULT_LAYER_CHOICES,
  packExtractSource,
  serviceCredit,
  type ArchiveServiceId,
  type BasemapLayerId,
  type Bounds,
  type LayerChoices,
  type PackExtractLayer,
} from '@huntclub/shared';

import { clubMapPackFile, clubPackExtractFile } from '../club/mapPackFiles';

export {
  BASEMAPS,
  baseOf,
  CLUB_PACK_SOURCE,
  DEFAULT_BASEMAP_LAYER,
  type BasemapLayerId,
} from '@huntclub/shared';

/** The part of a downloaded club map pack the map needs (see club/mapPacks). */
export type ClubPackLayer = {
  /** The pack, whose PMTiles archive on this phone is `clubMapPackFile(packId)`. */
  packId: string;
  bounds: Bounds;
  minZoom: number;
  maxZoom: number;
  /** Its extracts saved with it (`clubPackExtractFile(packId, ...)`): the contours, public land. */
  extracts: readonly ArchiveServiceId[];
};

/** Each pack's extracts, read from their files on the phone within the pack's bounds. */
const packExtractLayers = (clubPacks: readonly ClubPackLayer[]): PackExtractLayer[] =>
  clubPacks.flatMap((pack) =>
    pack.extracts.map((service) => ({
      service,
      source: packExtractSource(
        pack,
        service,
        clubPackExtractFile(pack.packId, ARCHIVE_SERVICES[service]).uri,
      ),
    })),
  );

/**
 * The MapLibre style for a set of layer choices: the shared style catalog (Hunt Hybrid, Hunt
 * Topo, Night Scout in the dark theme, red light's reds), read straight from the upstream tile
 * hosts (`tileHost: null`: the phone's saved offline areas are keyed by those URLs) or the phone's
 * own downloads, and our contours and public land from our tile host (D4: free users may read
 * tiles there, and call nothing else of ours), with the club's map pack right above the base
 * where it covers the map, and within each pack the contours and public land from its extracts
 * saved with it. MapLibre Native reads them straight from the files (pmtiles://), so they work
 * with no signal. The club's areas, property line, stands, names and
 * hunters are added over the style, so they always draw above it.
 */
export function mapStyle(
  choices: LayerChoices,
  clubPacks: readonly ClubPackLayer[] = [],
  theme: ThemeName = 'dark',
): StyleSpecification {
  const credit = serviceCredit(BASEMAPS[baseOf(choices.basemap)]);
  return buildMapStyle(choices, {
    theme,
    clubPacks: clubPacks.map((pack) =>
      clubPackSource(pack, { url: `pmtiles://${clubMapPackFile(pack.packId).uri}` }, credit),
    ),
    packExtracts: packExtractLayers(clubPacks),
    tileHost: null,
  }) as unknown as StyleSpecification;
}

/** A basemap layer's style with no overlays switched on (its preset's own overlays, if any). */
export const basemapStyle = (
  view: BasemapLayerId,
  clubPacks?: readonly ClubPackLayer[],
  theme?: ThemeName,
): StyleSpecification => mapStyle(chooseBasemap(DEFAULT_LAYER_CHOICES, view), clubPacks, theme);
