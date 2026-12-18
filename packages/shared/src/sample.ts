// The one sample property, shared by the web admin (drawn behind the sign-in form, captioned as a
// sample, and the tests' and demo's in-memory club) and the app's dev-only screenshot mode. Made
// up, in central Illinois: about a square mile, L-shaped, with two zones and three stands.
import type { Zone, Club, MapPack, Property, Stand } from './club/club';
import type { StandType } from './enums';
import { BASEMAPS, mapPackKey, polygonBounds, type BasemapId, type Bounds } from './tiles/maps';
import { clubWithProperties } from './club/properties';

/** A closed GeoJSON Polygon from [lon, lat] points (the first point repeated last). */
const polygon = (...points: [number, number][]) => ({
  type: 'Polygon' as const,
  coordinates: [[...points, points[0]!]],
});

export const SAMPLE_PROPERTY = {
  name: 'Oak Ridge Hunt Club',
  boundary: polygon(
    [-90, 40],
    [-89.981, 40],
    [-89.981, 40.007],
    [-89.986, 40.007],
    [-89.986, 40.0145],
    [-90, 40.0145],
  ),
  zones: {
    north: {
      name: 'North 40',
      boundary: polygon(
        [-89.9995, 40.0085],
        [-89.9905, 40.0085],
        [-89.9905, 40.014],
        [-89.9995, 40.014],
      ),
    },
    creek: {
      name: 'Creek Bottom',
      boundary: polygon(
        [-89.998, 40.0015],
        [-89.989, 40.0015],
        [-89.986, 40.005],
        [-89.995, 40.0065],
        [-89.998, 40.0045],
      ),
    },
  },
  stands: [
    {
      name: 'Creek Stand',
      type: 'tree_stand',
      lat: 40.0035,
      lon: -89.994,
      active: true,
    },
    {
      name: 'Big Oak Ladder',
      type: 'ladder',
      lat: 40.0118,
      lon: -89.9965,
      active: true,
    },
    {
      name: 'Field Blind',
      type: 'ground_blind',
      lat: 40.0098,
      lon: -89.9925,
      active: false,
    },
  ],
} as const;

/** Every sample stand is a real stand type (checked here, not at each use). */
SAMPLE_PROPERTY.stands satisfies readonly { type: StandType }[];

/** The sample club's id and its zones' ids, as the club service would have stored them. */
export const SAMPLE_CLUB_ID = '0b9c4b6e-6a43-4c55-9a1e-2f6a8f0c1a01';
const SAMPLE_ZONE_IDS = {
  north: '1f0c5c1a-2f4b-4b7e-8d2a-7c1e0a5b9d02',
  creek: '2a7d9e3b-5c6f-4e1a-9b8c-0d2e4f6a8b03',
} as const;
/** The sample club's one property (named after the club, as the properties migration names it). */
export const SAMPLE_PROPERTY_ID = '3b8e0f4c-6d7a-4b2c-8e9f-1a2b3c4d5e04';
/** When every sample record was made and last changed. */
export const SAMPLE_RECORD_TIME = '2026-11-01T12:00:00.000Z';
const sampleTimestamps = { createdAt: SAMPLE_RECORD_TIME, updatedAt: SAMPLE_RECORD_TIME };

/** The sample property's two zones, as the club service stores them. */
const sampleZones = () =>
  (['north', 'creek'] as const).map((key, i): Zone => ({
    id: SAMPLE_ZONE_IDS[key],
    clubId: SAMPLE_CLUB_ID,
    meshId: i + 1,
    propertyId: SAMPLE_PROPERTY_ID,
    ...SAMPLE_PROPERTY.zones[key],
    active: true,
    ...sampleTimestamps,
  }));

/** The sample property's three stands, as the club service stores them. */
const sampleStands = () =>
  SAMPLE_PROPERTY.stands.map((stand, i): Stand => ({
    id: `4d9f2a3b-5c6e-4f7a-9b0c-1d2e3f4a5b${String(i + 1).padStart(2, '0')}`,
    clubId: SAMPLE_CLUB_ID,
    meshId: i + 1,
    ...stand,
    ...sampleTimestamps,
  }));

/**
 * The sample property as the club service stores it (the shared wire types): the club, its one
 * property, its two zones and three stands, each with its id and radio (mesh) id. Fresh objects on each call, so a
 * caller may change them. The web's fake club API serves them; the app's screenshot mode saves
 * them on the phone as a synced club.
 */
export function sampleClubRecords(): {
  club: Club;
  properties: Property[];
  zones: Zone[];
  stands: Stand[];
} {
  // No typed (deeded) acreage: the property's acres are its drawn line's (propertyAcres), and
  // the club's their sum, worked out as the club API works them out (clubWithProperties). One
  // source, the shape: a hard-coded 640 once disagreed with the 558 its line encloses (UAT
  // 2026-12-11).
  const properties: Property[] = [
    {
      id: SAMPLE_PROPERTY_ID,
      clubId: SAMPLE_CLUB_ID,
      meshId: 1,
      name: SAMPLE_PROPERTY.name,
      boundary: SAMPLE_PROPERTY.boundary,
      active: true,
      ...sampleTimestamps,
    },
  ];
  return {
    club: clubWithProperties(
      {
        id: SAMPLE_CLUB_ID,
        name: SAMPLE_PROPERTY.name,
        region: 'US',
        overdueGraceMinutes: 30,
        ...sampleTimestamps,
      },
      properties,
    ),
    properties,
    zones: sampleZones(),
    stands: sampleStands(),
  };
}

/**
 * The sample property's public aerial map pack: the archive is committed at
 * web/sample-pack/<key> (built by web/scripts/sample-pack.ts) and deployed by infra's Web stack
 * to packs/sample/<id>.pmtiles. A new archive takes a new id: packs are cached for a year.
 */
export const SAMPLE_PACK_ID = '5e0a3b4c-6d7e-4f8a-9b0c-1d2e3f4a5c01';
/** The key folder of the public sample pack (not a club). */
export const SAMPLE_PACK_OWNER = 'sample';
/**
 * The web workspace folder that holds the committed archive at its bucket key
 * (web/sample-pack/packs/sample/<id>.pmtiles): infra deploys the folder as it is.
 */
export const SAMPLE_PACK_FOLDER = 'sample-pack';

/** The basemap the sample pack is cut from. */
export const SAMPLE_PACK_BASEMAP: BasemapId = 'aerial';
/** One map zoom: the deepest USGS level, a square mile in about two dozen tiles. */
const SAMPLE_PACK_ZOOM = 15;
const SAMPLE_PACK_BUILT_AT = '2026-12-03T12:00:00.000Z';
/**
 * Aerial beyond the property on every side, as a share of its width and height: the web's
 * sign-in map pane fits the property and must be imagery edge to edge, from a tall 1024 window
 * (the pane about 450 wide) to a wide 1920 one (redesign spec 6.3; web/scripts/shoot.ts checks it).
 */
const SAMPLE_PACK_SURROUND = 1;

/** `bounds` grown by `share` of its own width and height on every side. */
const grown = ([west, south, east, north]: Bounds, share: number): Bounds => {
  const dx = (east - west) * share;
  const dy = (north - south) * share;
  return [west - dx, south - dy, east + dx, north + dy];
};

/**
 * The sample pack as the club API would list it for `owner` (a club id, or SAMPLE_PACK_OWNER):
 * the web's sign-in backdrop and demo club, and the club map pack the app's screenshot mode
 * saves on the phone.
 */
export function samplePack(owner: string): Extract<MapPack, { status: 'ready' }> {
  return {
    id: SAMPLE_PACK_ID,
    clubId: owner,
    propertyId: SAMPLE_PROPERTY_ID,
    bounds: grown(polygonBounds(SAMPLE_PROPERTY.boundary), SAMPLE_PACK_SURROUND),
    minZoom: SAMPLE_PACK_ZOOM,
    maxZoom: SAMPLE_PACK_ZOOM,
    source: BASEMAPS[SAMPLE_PACK_BASEMAP].source,
    s3Key: mapPackKey(owner, SAMPLE_PACK_ID),
    status: 'ready',
    sizeBytes: 0,
    builtAt: SAMPLE_PACK_BUILT_AT,
    createdAt: SAMPLE_PACK_BUILT_AT,
    updatedAt: SAMPLE_PACK_BUILT_AT,
  };
}

/** The public sample pack: packs/sample/<id>.pmtiles. */
export const SAMPLE_PACK = samplePack(SAMPLE_PACK_OWNER);

/**
 * The committed archive's path in the web workspace (sample-pack/packs/sample/<id>.pmtiles), for
 * the scripts that read it: the web's (from web/) and the app's screenshot driver.
 */
export const SAMPLE_PACK_ARCHIVE = `${SAMPLE_PACK_FOLDER}/${SAMPLE_PACK.s3Key}`;
