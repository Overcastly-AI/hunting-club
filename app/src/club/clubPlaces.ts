/**
 * The club's places as saved on this phone (works offline): its properties, stands and zones, in
 * the shapes check-in, the radio, the Map tab and the club map editor use.
 */
import type { Polygon, StandType } from '@huntclub/shared';

import type { ClubProperty, ClubStand, ClubZone } from '../checkin/placement';
import type { SqlDatabase } from '../db/types';
import { unsyncedPlaceIds } from './edits';

/** A shape as saved on the phone (GeoJSON text), or null. */
const parsePolygon = (json: string | null) => (json ? (JSON.parse(json) as Polygon | null) : null);

/** The club's active properties with mesh ids: where a point is (placeAt), on the phone. */
export async function loadClubProperties(db: SqlDatabase, clubId: string): Promise<ClubProperty[]> {
  const rows = await db.getAllAsync<{ meshId: number; name: string; boundary: string }>(
    `SELECT mesh_id AS meshId, name, boundary FROM properties
     WHERE club_id = ? AND active = 1 AND mesh_id IS NOT NULL ORDER BY mesh_id`,
    clubId,
  );
  return rows.flatMap(({ boundary, ...property }) => {
    const shape = parsePolygon(boundary);
    return shape ? [{ ...property, boundary: shape }] : [];
  });
}

/** Active stands with mesh ids, in the shape check-in and the board use. */
export async function loadClubStands(db: SqlDatabase, clubId: string): Promise<ClubStand[]> {
  const rows = await db.getAllAsync<{
    mesh_id: number;
    name: string;
    type: StandType;
    lat: number;
    lon: number;
  }>(
    `SELECT mesh_id, name, type, lat, lon FROM stands
     WHERE club_id = ? AND active = 1 AND mesh_id IS NOT NULL ORDER BY name`,
    clubId,
  );
  return rows.map((r) => ({
    meshId: r.mesh_id,
    name: r.name,
    type: r.type,
    position: { lat: r.lat, lon: r.lon },
  }));
}

export async function loadClubZones(db: SqlDatabase, clubId: string): Promise<ClubZone[]> {
  const rows = await db.getAllAsync<{ meshId: number; name: string; boundary: string | null }>(
    `SELECT mesh_id AS meshId, name, boundary FROM zones
     WHERE club_id = ? AND active = 1 AND mesh_id IS NOT NULL ORDER BY name`,
    clubId,
  );
  return rows.map(({ boundary, ...zone }) => {
    const shape = parsePolygon(boundary);
    return shape ? { ...zone, boundary: shape } : zone;
  });
}

/** A stand as the club map editor shows it: every one, a new one not synced yet too. */
export type PlanStand = {
  id: string;
  name: string;
  type: StandType;
  lat: number;
  lon: number;
  /** In the cloud (a new one made here waits for signal; check-in can use it either way). */
  synced: boolean;
};

/**
 * A property as the club's maps draw it: its name, its line and the deeded acreage typed for it
 * (none: the line's), a new one not synced yet too.
 */
export type PlanProperty = {
  id: string;
  /** Its mesh id, once the cloud gave it one (none for one made here without signal). */
  meshId?: number;
  name: string;
  boundary: Polygon;
  acreage?: number;
  /** In the cloud (a new one made here waits for signal). */
  synced: boolean;
};

/** A zone as the club's maps draw it: every one with an outline, a new one not synced yet too. */
export type PlanZone = {
  id: string;
  /** Its mesh id, once the cloud gave it one (none for one made here without signal). */
  meshId?: number;
  name: string;
  boundary: Polygon;
  /** The property it belongs to (none for an area synced from before zones until the next sync). */
  propertyId?: string;
  /** In the cloud (a new one made here waits for signal; check-in can use it either way). */
  synced: boolean;
};

/**
 * The club's ground on every member's Map tab: its properties (first first: the lowest mesh id,
 * a new one not synced yet last) and its zones (read only).
 */
export type ClubGround = { properties: PlanProperty[]; zones: PlanZone[] };

/** What the club map editor draws: the properties, the zones and the stands. */
export type ClubPlan = ClubGround & { stands: PlanStand[] };

const meshIdOf = (meshId: number | null) => (meshId === null ? {} : { meshId });

type GroundPropertyRow = {
  id: string;
  mesh_id: number | null;
  name: string;
  boundary: string;
  acreage: number | null;
};

type GroundZoneRow = {
  id: string;
  mesh_id: number | null;
  name: string;
  boundary: string | null;
  property_id: string | null;
};

/** A saved property as the club's maps draw it; none without a line. */
const groundPropertyOf =
  (unsynced: ReadonlySet<string>) =>
  ({ boundary, acreage, mesh_id, ...property }: GroundPropertyRow): PlanProperty[] => {
    const shape = parsePolygon(boundary);
    if (!shape) return [];
    const acres = acreage === null ? {} : { acreage };
    return [
      {
        ...property,
        ...meshIdOf(mesh_id),
        boundary: shape,
        ...acres,
        synced: !unsynced.has(property.id),
      },
    ];
  };

/** A saved zone as the club's maps draw it; none without an outline. */
const groundZoneOf =
  (unsynced: ReadonlySet<string>) =>
  ({ boundary, mesh_id, property_id, ...zone }: GroundZoneRow): PlanZone[] => {
    const shape = parsePolygon(boundary);
    if (!shape) return [];
    const home = property_id === null ? {} : { propertyId: property_id };
    return [
      {
        ...zone,
        ...meshIdOf(mesh_id),
        ...home,
        boundary: shape,
        synced: !unsynced.has(zone.id),
      },
    ];
  };

/** The club's properties and zones as saved on this phone (works offline). */
export async function loadClubGround(db: SqlDatabase, clubId: string): Promise<ClubGround> {
  const [properties, zones, unsynced] = await Promise.all([
    db.getAllAsync<GroundPropertyRow>(
      `SELECT id, mesh_id, name, boundary, acreage FROM properties
       WHERE club_id = ? AND active = 1 ORDER BY mesh_id IS NULL, mesh_id, name`,
      clubId,
    ),
    db.getAllAsync<GroundZoneRow>(
      `SELECT id, mesh_id, name, boundary, property_id FROM zones
       WHERE club_id = ? AND active = 1 ORDER BY name`,
      clubId,
    ),
    unsyncedPlaceIds(db, clubId),
  ]);
  return {
    properties: properties.flatMap(groundPropertyOf(unsynced)),
    zones: zones.flatMap(groundZoneOf(unsynced)),
  };
}

export async function loadClubPlan(db: SqlDatabase, clubId: string): Promise<ClubPlan> {
  const [ground, stands, unsynced] = await Promise.all([
    loadClubGround(db, clubId),
    db.getAllAsync<Omit<PlanStand, 'synced'>>(
      `SELECT id, name, type, lat, lon FROM stands
       WHERE club_id = ? AND active = 1 ORDER BY name`,
      clubId,
    ),
    unsyncedPlaceIds(db, clubId),
  ]);
  return {
    ...ground,
    stands: stands.map((stand) => ({ ...stand, synced: !unsynced.has(stand.id) })),
  };
}
