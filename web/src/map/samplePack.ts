// The sample property's aerial map pack. The sign-in page draws it, dimmed, under the sample
// property, read exactly as My club reads a club's own pack (basemap.ts): same-origin range
// requests for packs/sample/<id>.pmtiles on the web bucket, nothing in the CSP to loosen. The
// archive is committed at sample-pack/<key> (scripts/sample-pack.ts builds it with the real
// map-pack builder from USGS) and infra's Web stack deploys it with the site. The dev-only demo
// lists the same pack for its club, and the screenshot script (scripts/shoot.ts) serves it.
import { BASEMAPS, mapPackKey, polygonBounds, type BasemapId, type Bounds } from '@huntclub/shared';
import { SAMPLE_PACK_ID, SAMPLE_PACK_OWNER, SAMPLE_PROPERTY } from '@huntclub/shared/sample';
import type { ReadyPack } from './basemap';

const BASEMAP: BasemapId = 'aerial';
/** One map zoom: the deepest USGS level, a square mile in about two dozen tiles. */
const ZOOM = 15;
const BUILT_AT = '2026-12-03T12:00:00.000Z';
/**
 * Aerial beyond the property on every side, as a share of its width and height: the sign-in map
 * pane fits the property and must be imagery edge to edge, from a tall 1024 window (the pane about
 * 450 wide) to a wide 1920 one (redesign spec 6.3; web/scripts/shoot.ts checks it).
 */
const SURROUND = 1;

/** `bounds` grown by `share` of its own width and height on every side. */
const grown = ([west, south, east, north]: Bounds, share: number): Bounds => {
  const dx = (east - west) * share;
  const dy = (north - south) * share;
  return [west - dx, south - dy, east + dx, north + dy];
};

/** The sample pack as the club API would list it for `owner` (a club id, or SAMPLE_PACK_OWNER). */
export function samplePack(owner: string): ReadyPack {
  return {
    id: SAMPLE_PACK_ID,
    clubId: owner,
    bounds: grown(polygonBounds(SAMPLE_PROPERTY.boundary), SURROUND),
    minZoom: ZOOM,
    maxZoom: ZOOM,
    source: BASEMAPS[BASEMAP].source,
    s3Key: mapPackKey(owner, SAMPLE_PACK_ID),
    status: 'ready',
    sizeBytes: 0,
    builtAt: BUILT_AT,
    createdAt: BUILT_AT,
    updatedAt: BUILT_AT,
  };
}

/** The pack behind the sign-in form: packs/sample/<id>.pmtiles. */
export const SAMPLE_PACK = samplePack(SAMPLE_PACK_OWNER);

/** What the map-pack builder is asked to build for it. */
export function samplePackBuild(owner: string) {
  const pack = samplePack(owner);
  return {
    clubId: owner,
    packId: pack.id,
    basemap: BASEMAP,
    bounds: pack.bounds,
    minZoom: pack.minZoom,
    maxZoom: pack.maxZoom,
  };
}
