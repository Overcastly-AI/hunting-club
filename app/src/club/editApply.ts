/**
 * A club admin's edits laid on the phone's copy of the club (SQLite): at once when queued
 * (edits.ts), and again over each download while they wait (reapplyQueuedEdits).
 */
import { derivedMeshId, type StandType } from '@huntclub/shared';

import type { SqlDatabase, SqlStatements, SqlValue } from '../db/types';
import {
  EDIT_KINDS,
  type ClubDetailsEdit,
  type LineEdit,
  type PlaceTable,
  type PropertyEdit,
  type StandEdit,
  type ZoneEdit,
} from './editTypes';
import { loadOutbox } from './outbox';

/** The club's details on the phone. */
export async function applyClubDetails(
  db: SqlStatements,
  clubId: string,
  edit: ClubDetailsEdit,
  now: number,
): Promise<void> {
  const { name, region, overdueGraceMinutes } = edit.fields;
  await db.runAsync(
    `UPDATE groups SET name = ?, region = ?, overdue_grace_minutes = ?, updated_at = ?
     WHERE id = ? AND kind = 'club'`,
    name,
    region,
    overdueGraceMinutes,
    now,
    clubId,
  );
}

/**
 * Lays every map edit of `userId` (the signed-in account) still waiting back over the club as last
 * downloaded, so an edit made offline stays on the map until the cloud has it. Another account's
 * waits unseen, as the club has the map, until that account signs in again (outbox.ts).
 */
export async function reapplyQueuedEdits(
  db: SqlDatabase,
  userId: string | undefined,
  now: number,
): Promise<void> {
  if (!userId) return;
  for (const entry of await loadOutbox(db, EDIT_KINDS, userId)) {
    if (!entry.clubId) continue;
    if (entry.kind === 'propertyLine') await applyLine(db, entry.clubId, entry.payload as LineEdit);
    else if (entry.kind === 'club')
      await applyClubDetails(db, entry.clubId, entry.payload as ClubDetailsEdit, now);
    else if (entry.kind === 'property')
      await applyProperty(db, entry.clubId, entry.payload as PropertyEdit, now);
    else if (entry.kind === 'stand')
      await applyStand(db, entry.clubId, entry.payload as StandEdit, now);
    else await applyZone(db, entry.clubId, entry.payload as ZoneEdit, now);
  }
}

/** The club's line from an app before properties, on the phone: its first property's line. */
async function applyLine(db: SqlStatements, clubId: string, edit: LineEdit): Promise<void> {
  await db.runAsync(
    `UPDATE properties SET boundary = ? WHERE id =
       (SELECT id FROM properties WHERE club_id = ? AND active = 1
        ORDER BY mesh_id IS NULL, mesh_id LIMIT 1)`,
    JSON.stringify(edit.boundary),
    clubId,
  );
}
/**
 * The mesh id a place gets on the phone: a new one (`create`) its derived id at once, so check-in
 * can use it before it syncs, unless another place of the club here has that id (then none, and
 * check-in waits for the club API to give it one); an existing one keeps the id it has.
 */
function localMeshId(
  table: PlaceTable,
  place: { clubId: string; id: string; create: boolean },
): { sql: string; params: SqlValue[] } {
  if (!place.create) return { sql: 'NULL', params: [] };
  const meshId = derivedMeshId(place.id);
  return {
    sql: `(SELECT ? WHERE NOT EXISTS
            (SELECT 1 FROM ${table} WHERE club_id = ? AND mesh_id = ? AND id <> ?))`,
    params: [meshId, place.clubId, meshId, place.id],
  };
}

/**
 * What refers to a stand or a zone on the phone, cleared when it is deleted, as the club API
 * clears its references (club-data deletePlace): check-ins and harvests at a deleted stand or
 * zone keep their record with no place.
 */
const PLACE_REFERENCES: Record<PlaceTable, { column: string; tables: readonly string[] }> = {
  // Nothing on the phone names a property yet (zones and check-ins do from Milestone 16).
  properties: { column: 'property_id', tables: [] },
  stands: { column: 'stand_id', tables: ['check_ins', 'harvests'] },
  // A stand's zone is where it stands (placeAt), never stored.
  zones: { column: 'zone_id', tables: ['check_ins', 'harvests'] },
};

/** Deletes a stand or a zone from the phone, its references cleared first (PLACE_REFERENCES). */
async function deletePlace(
  db: SqlStatements,
  table: PlaceTable,
  clubId: string,
  id: string,
): Promise<void> {
  const { column, tables } = PLACE_REFERENCES[table];
  for (const referencing of tables) {
    // Only the club's own stands; check-ins and harvests name a place by its id alone.
    const inClub = referencing === 'stands' ? ' AND club_id = ?' : '';
    await db.runAsync(
      `UPDATE ${referencing} SET ${column} = NULL WHERE ${column} = ?${inClub}`,
      id,
      ...(inClub ? [clubId] : []),
    );
  }
  await db.runAsync(`DELETE FROM ${table} WHERE id = ? AND club_id = ?`, id, clubId);
}

/**
 * A property on the phone as edited: saved (a new one with its derived mesh id: localMeshId), or
 * deleted (deletePlace).
 */
export async function applyProperty(
  db: SqlStatements,
  clubId: string,
  edit: PropertyEdit,
  now: number,
): Promise<void> {
  if (edit.delete) return deletePlace(db, 'properties', clubId, edit.propertyId);
  const { name, boundary, acreage } = edit.fields;
  const meshId = localMeshId('properties', { clubId, id: edit.propertyId, create: edit.create });
  await db.runAsync(
    `INSERT INTO properties (id, club_id, mesh_id, name, boundary, acreage, active, updated_at)
     VALUES (?, ?, ${meshId.sql}, ?, ?, ?, 1, ?)
     ON CONFLICT (id) DO UPDATE SET
       name = excluded.name, boundary = excluded.boundary, acreage = excluded.acreage,
       updated_at = excluded.updated_at`,
    edit.propertyId,
    clubId,
    ...meshId.params,
    name,
    JSON.stringify(boundary),
    acreage ?? null,
    now,
  );
}

/**
 * A stand on the phone as edited: saved (a new one with its derived mesh id: localMeshId), or
 * deleted (deletePlace).
 */
export async function applyStand(
  db: SqlStatements,
  clubId: string,
  edit: StandEdit,
  now: number,
): Promise<void> {
  if (edit.delete) return deletePlace(db, 'stands', clubId, edit.standId);
  const { name, type, lat, lon } = edit.fields;
  const meshId = localMeshId('stands', { clubId, id: edit.standId, create: edit.create });
  await db.runAsync(
    `INSERT INTO stands (id, club_id, mesh_id, name, type, lat, lon, active, updated_at)
     VALUES (?, ?, ${meshId.sql}, ?, ?, ?, ?, 1, ?)
     ON CONFLICT (id) DO UPDATE SET
       name = excluded.name, type = excluded.type, lat = excluded.lat, lon = excluded.lon,
       updated_at = excluded.updated_at`,
    edit.standId,
    clubId,
    ...meshId.params,
    name,
    type satisfies StandType,
    lat,
    lon,
    now,
  );
}

/**
 * A zone on the phone as edited: saved (a new one with its derived mesh id: localMeshId), or
 * deleted (deletePlace).
 */
export async function applyZone(
  db: SqlStatements,
  clubId: string,
  edit: ZoneEdit,
  now: number,
): Promise<void> {
  if (edit.delete) return deletePlace(db, 'zones', clubId, edit.zoneId);
  const meshId = localMeshId('zones', { clubId, id: edit.zoneId, create: edit.create });
  await db.runAsync(
    `INSERT INTO zones (id, club_id, mesh_id, property_id, name, boundary, active, updated_at)
     VALUES (?, ?, ${meshId.sql}, ?, ?, ?, 1, ?)
     ON CONFLICT (id) DO UPDATE SET
       property_id = excluded.property_id, name = excluded.name, boundary = excluded.boundary,
       updated_at = excluded.updated_at`,
    edit.zoneId,
    clubId,
    ...meshId.params,
    edit.fields.propertyId ?? null,
    edit.fields.name,
    JSON.stringify(edit.fields.boundary),
    now,
  );
}
