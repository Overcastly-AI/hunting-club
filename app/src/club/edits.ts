/**
 * A club admin's map edits in the app: adding, redrawing, renaming and deleting properties (and
 * typing a property's deeded acreage), adding, moving, renaming and deleting stands, and adding,
 * redrawing, renaming and deleting areas. Every edit works offline, as a rename does (nameSync.ts): it is saved on the phone at once (so
 * the map shows it) and queued in the club outbox (outbox.ts), each newer edit of the same line
 * stand or area replacing the one waiting. The club sync sends the queue through the shared club API
 * client before it downloads the club, and lays any edit still waiting back over what it
 * downloaded. Whether an edit may be saved is the shared rule (checkProperty, checkStand, checkArea),
 * and the club API checks the admin role again. Members never get here (the editor is admins only).
 *
 * A new property, stand or area gets its mesh id on the phone at once, derived from its id by the shared
 * rule (@huntclub/shared meshIds.ts), so a check-in over the mesh can name it before it syncs;
 * its create proposes that id, and the club API keeps it unless another place claimed it first;
 * then the sync reports the new id (Renumbered), so a check-in there is announced again under it.
 * An edit the club API refuses is discarded and noted for the hunter (refusals.ts).
 */
import type { MeshIdRenumbering } from '@huntclub/core';
import {
  derivedMeshId,
  propertyUpdateOf,
  type PropertyFields,
  type AreaCreate,
  type ClubApiClient,
  type Polygon,
  type StandCreate,
  type StandType,
} from '@huntclub/shared';
import { randomUUID } from 'expo-crypto';

import type { SqlDatabase, SqlValue } from '../db/types';
import {
  loadOutbox,
  loadOutboxEntry,
  putInOutbox,
  rekeyOutboxEntry,
  removeFromOutbox,
  type OutboxEntry,
} from './outbox';
import type { OutboxKind } from './outboxKinds';
import { isRefusal, recordRefusal, type EditKind, type RefusedEdit } from './refusals';

/** The map edits in the outbox (the name has its own sender, nameSync.ts). */
const EDIT_KINDS = [
  'propertyLine',
  'property',
  'stand',
  'area',
] as const satisfies readonly EditKind[];

/** A stand's fields as the editor saves them (what the shared stand schema passed). */
export type StandFields = Pick<StandCreate, 'name' | 'type' | 'lat' | 'lon'>;
/** An area's fields as the editor saves them (what the shared area rules passed: checkArea). */
export type AreaFields = Pick<AreaCreate, 'name' | 'boundary'>;

/** The club's one line, as an app from before properties queued it (still sent if it waits). */
type LineEdit = { boundary: Polygon };
/** Not in the cloud yet: the club API creates it (its id here is the phone's own). */
type Pending = { create: boolean };
/**
 * A stand's or an area's edit: its fields, or a delete (with its name, for a refusal's note). A
 * delete of a place the cloud never had (`create`) is never sent; one made while its create was
 * on the way deletes it once created.
 */
type Deletable<F> = { fields: F; delete?: never } | { delete: true; name?: string | null };
type StandEdit = Pending & { standId: string } & Deletable<StandFields>;
type AreaEdit = Pending & { areaId: string } & Deletable<AreaFields>;
type PropertyEdit = Pending & { propertyId: string } & Deletable<PropertyFields>;

/** A place edit's fields: never asked of a delete (sendPlace sends a delete without them). */
function fieldsOf<F>(edit: Deletable<F>): F {
  if (edit.delete) throw new Error('a delete has no fields');
  return edit.fields;
}

/**
 * A stand or area this phone made offline that the club created under a different mesh id than
 * its derived one (another place claimed that first): `from` is the id this phone used on the
 * radio, `to` the club's.
 */
export type Renumbered = {
  clubId: string;
  kind: 'property' | 'stand' | 'area';
  from: number;
  to: number;
};

/** The club's renumbered places as the check-in needs them (old id to new, by kind), if any. */
export function renumberingOf(
  clubId: string,
  renumbered: readonly Renumbered[],
): MeshIdRenumbering | undefined {
  const mine = renumbered.filter((r) => r.clubId === clubId);
  if (mine.length === 0) return undefined;
  const of = (kind: Renumbered['kind']) =>
    new Map(mine.filter((r) => r.kind === kind).map((r) => [r.from, r.to] as const));
  return { stands: of('stand'), areas: of('area') };
}

const propertyKey = (clubId: string, propertyId: string) => `property:${clubId}:${propertyId}`;
const standKey = (clubId: string, standId: string) => `stand:${clubId}:${standId}`;
const areaKey = (clubId: string, areaId: string) => `area:${clubId}:${areaId}`;

/**
 * Saves a property, a stand or an area on the phone and queues it under `key(id)`: a new one (no `id`) gets
 * the phone's own id until the cloud creates it, and stays a create when it is edited (or
 * deleted) again before then. Returns its id here and the outbox key.
 */
async function queuePlace<E extends Pending>(
  db: SqlDatabase,
  place: {
    clubId: string;
    kind: OutboxKind;
    key: (id: string) => string;
    id: string | undefined;
    edit: (id: string, create: boolean) => E;
    apply: (edit: E) => Promise<void>;
  },
  now: number,
  newId: () => string,
): Promise<{ id: string; key: string }> {
  const id = place.id ?? newId();
  const key = place.key(id);
  await db.withTransactionAsync(async () => {
    const waiting = await loadOutboxEntry<E>(db, key);
    const edit = place.edit(id, place.id === undefined || waiting?.payload.create === true);
    await place.apply(edit);
    await putInOutbox<E>(db, { key, kind: place.kind, clubId: place.clubId, payload: edit }, now);
  });
  return { id, key };
}

/** Saves a stand on the phone and queues it (a new one with no `standId`: queuePlace). */
export async function queueStand(
  db: SqlDatabase,
  clubId: string,
  stand: { standId?: string | undefined; fields: StandFields },
  now: number,
  newId: () => string = randomUUID,
): Promise<{ standId: string; key: string }> {
  const { id, key } = await queuePlace<StandEdit>(
    db,
    {
      clubId,
      kind: 'stand',
      key: (standId) => standKey(clubId, standId),
      id: stand.standId,
      edit: (standId, create) => ({ standId, create, fields: stand.fields }),
      apply: (edit) => applyStand(db, clubId, edit, now),
    },
    now,
    newId,
  );
  return { standId: id, key };
}

/** Saves a property (new, renamed, redrawn or its acreage typed) on the phone and queues it. */
export async function queueProperty(
  db: SqlDatabase,
  clubId: string,
  property: { propertyId?: string | undefined; fields: PropertyFields },
  now: number,
  newId: () => string = randomUUID,
): Promise<{ propertyId: string; key: string }> {
  const { id, key } = await queuePlace<PropertyEdit>(
    db,
    {
      clubId,
      kind: 'property',
      key: (propertyId) => propertyKey(clubId, propertyId),
      id: property.propertyId,
      edit: (propertyId, create) => ({ propertyId, create, fields: property.fields }),
      apply: (edit) => applyProperty(db, clubId, edit, now),
    },
    now,
    newId,
  );
  return { propertyId: id, key };
}

/** Saves an area (new, renamed or redrawn) on the phone and queues it (queuePlace). */
export async function queueArea(
  db: SqlDatabase,
  clubId: string,
  area: { areaId?: string | undefined; fields: AreaFields },
  now: number,
  newId: () => string = randomUUID,
): Promise<{ areaId: string; key: string }> {
  const { id, key } = await queuePlace<AreaEdit>(
    db,
    {
      clubId,
      kind: 'area',
      key: (areaId) => areaKey(clubId, areaId),
      id: area.areaId,
      edit: (areaId, create) => ({ areaId, create, fields: area.fields }),
      apply: (edit) => applyArea(db, clubId, edit, now),
    },
    now,
    newId,
  );
  return { areaId: id, key };
}

/**
 * Deletes a property, a stand or an area from the phone at once and queues the delete, with
 * its name as it was, for a refusal's note. Returns the outbox key.
 */
async function queuePlaceDelete<E extends Pending>(
  db: SqlDatabase,
  place: {
    clubId: string;
    table: PlaceTable;
    kind: OutboxKind;
    key: (id: string) => string;
    id: string;
    edit: (create: boolean, name: string | null) => E;
    apply: (edit: E) => Promise<void>;
  },
  now: number,
): Promise<string> {
  const { clubId, table, id } = place;
  const name =
    (
      await db.getFirstAsync<{ name: string }>(
        `SELECT name FROM ${table} WHERE id = ? AND club_id = ?`,
        id,
        clubId,
      )
    )?.name ?? null;
  const { key } = await queuePlace<E>(
    db,
    { ...place, edit: (_id, create) => place.edit(create, name) },
    now,
    randomUUID,
  );
  return key;
}

/** Deletes a stand from the phone at once and queues the delete for the cloud. */
export const queueStandDelete = (db: SqlDatabase, clubId: string, standId: string, now: number) =>
  queuePlaceDelete<StandEdit>(
    db,
    {
      clubId,
      table: 'stands',
      kind: 'stand',
      key: (id) => standKey(clubId, id),
      id: standId,
      edit: (create, name) => ({ standId, create, delete: true, name }),
      apply: (edit) => applyStand(db, clubId, edit, now),
    },
    now,
  );

/** Deletes a property from the phone at once and queues the delete for the cloud. */
export const queuePropertyDelete = (
  db: SqlDatabase,
  clubId: string,
  propertyId: string,
  now: number,
) =>
  queuePlaceDelete<PropertyEdit>(
    db,
    {
      clubId,
      table: 'properties',
      kind: 'property',
      key: (id) => propertyKey(clubId, id),
      id: propertyId,
      edit: (create, name) => ({ propertyId, create, delete: true, name }),
      apply: (edit) => applyProperty(db, clubId, edit, now),
    },
    now,
  );

/** Deletes an area from the phone at once and queues the delete for the cloud. */
export const queueAreaDelete = (db: SqlDatabase, clubId: string, areaId: string, now: number) =>
  queuePlaceDelete<AreaEdit>(
    db,
    {
      clubId,
      table: 'areas',
      kind: 'area',
      key: (id) => areaKey(clubId, id),
      id: areaId,
      edit: (create, name) => ({ areaId, create, delete: true, name }),
      apply: (edit) => applyArea(db, clubId, edit, now),
    },
    now,
  );

/** The id of the place an edit is of. */
const placeIdOf = (edit: StandEdit | AreaEdit | PropertyEdit) =>
  'standId' in edit ? edit.standId : 'areaId' in edit ? edit.areaId : edit.propertyId;

/**
 * The ids of the new properties, stands and areas made on this phone that the cloud does not
 * have yet.
 */
export async function unsyncedPlaceIds(db: SqlDatabase, clubId: string): Promise<Set<string>> {
  const waiting = await loadOutbox(db, ['property', 'stand', 'area']);
  return new Set(
    waiting.flatMap(({ clubId: club, payload }) => {
      const edit = payload as StandEdit | AreaEdit | PropertyEdit;
      return club === clubId && edit.create ? [placeIdOf(edit)] : [];
    }),
  );
}

/** The edit is still waiting for the cloud. */
export const isQueued = async (db: SqlDatabase, key: string) =>
  (await loadOutboxEntry(db, key)) !== null;

/**
 * Sends every map edit waiting, oldest first. A sent edit leaves the outbox unless a newer edit
 * of the same thing replaced it meanwhile; a stand the cloud has just created keeps that newer
 * edit as an update under its new id. An edit the club API refuses is discarded, never sent
 * again (it would be refused again; the next download shows the club as it is), and noted for
 * the hunter (refusals.ts). No signal or a server hiccup keeps it waiting. Also returns the new
 * places the club gave another mesh id than the one used here (Renumbered), and the clubs whose
 * map an edit changed (`changed`: the radio says so to the club, core standList.ts).
 */
export async function sendQueuedEdits(
  db: SqlDatabase,
  api: ClubApiClient,
  now: number = Date.now(),
): Promise<{ failed: number; refused: number; renumbered: Renumbered[]; changed: string[] }> {
  let failed = 0;
  let refused = 0;
  const renumbered: Renumbered[] = [];
  const changed = new Set<string>();
  for (const entry of await loadOutbox(db, EDIT_KINDS)) {
    const clubId = entry.clubId;
    if (!clubId) continue;
    try {
      if (entry.kind === 'propertyLine') {
        // The club API saves it as the club's first property's line.
        await api.updateClub(clubId, { boundary: (entry.payload as LineEdit).boundary });
        await removeFromOutbox(db, entry);
      } else if (entry.kind === 'property') {
        const ids = await sendProperty(db, api, clubId, entry as OutboxEntry<PropertyEdit>);
        if (ids) renumbered.push({ clubId, kind: 'property', ...ids });
      } else if (entry.kind === 'stand') {
        const ids = await sendStand(db, api, clubId, entry as OutboxEntry<StandEdit>);
        if (ids) renumbered.push({ clubId, kind: 'stand', ...ids });
      } else {
        const ids = await sendArea(db, api, clubId, entry as OutboxEntry<AreaEdit>);
        if (ids) renumbered.push({ clubId, kind: 'area', ...ids });
      }
      changed.add(clubId);
    } catch (error) {
      if (!isRefusal(error)) {
        failed += 1;
        continue;
      }
      refused += 1;
      // Noted only once discarded: a newer edit of the same thing made meanwhile still goes.
      await db.withTransactionAsync(async () => {
        if (await removeFromOutbox(db, entry)) {
          await recordRefusal(db, refusedEdit(entry, clubId), error, now);
        }
      });
    }
  }
  return { failed, refused, renumbered, changed: [...changed] };
}

/** What sendQueuedEdits reports when it could not run at all (no signal): one failure. */
export const EDITS_NOT_SENT = { failed: 1, refused: 0, renumbered: [], changed: [] } as const;

/** What a refused edit's note says it was: its kind, a delete or not, and its name. */
function refusedEdit(
  entry: OutboxEntry,
  clubId: string,
): Pick<RefusedEdit, 'key' | 'clubId' | 'kind' | 'deleted' | 'name'> {
  const base = { key: entry.key, clubId, kind: entry.kind as EditKind };
  if (entry.kind === 'propertyLine') return { ...base, deleted: false, name: null };
  const edit = entry.payload as StandEdit | AreaEdit | PropertyEdit;
  if ('fields' in edit) return { ...base, deleted: false, name: edit.fields.name };
  return { ...base, deleted: true, name: edit.name ?? null };
}

/**
 * Sends one property, stand or area edit: an update, a create, or a delete; a delete of one the
 * cloud never had is not sent at all. A place the cloud has just created keeps any newer edit
 * made meanwhile (a move, a rename, a delete) as an edit of the new place, under its new id.
 * Returns the place's mesh ids when the club created it under another one than this phone used
 * (`from`, its derived id, set here only when no other place here had it: localMeshId).
 */
async function sendPlace<E extends Pending & { delete?: true }>(
  db: SqlDatabase,
  entry: OutboxEntry<E>,
  place: { table: PlaceTable; id: string },
  send: {
    create: () => Promise<{ id: string; meshId: number }>;
    update: () => Promise<unknown>;
    remove: () => Promise<unknown>;
    /** The newer edit, now of the place the cloud created as `id`, and its key. */
    created: (newer: E, id: string) => { key: string; payload: E };
  },
): Promise<Pick<Renumbered, 'from' | 'to'> | null> {
  const { create } = entry.payload;
  if (entry.payload.delete || !create) {
    if (!create) await (entry.payload.delete ? send.remove() : send.update());
    await removeFromOutbox(db, entry);
    return null;
  }
  const used = await db.getFirstAsync<{ mesh_id: number | null }>(
    `SELECT mesh_id FROM ${place.table} WHERE id = ?`,
    place.id,
  );
  const saved = await send.create();
  const from = used?.mesh_id ?? null;
  const ids = from !== null && from !== saved.meshId ? { from, to: saved.meshId } : null;
  if (await removeFromOutbox(db, entry)) return ids;
  const newer = await loadOutboxEntry<E>(db, entry.key);
  if (newer) await rekeyOutboxEntry<E>(db, entry.key, send.created(newer.payload, saved.id));
  return ids;
}

const sendStand = (
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  entry: OutboxEntry<StandEdit>,
) => {
  const edit = entry.payload;
  const { standId } = edit;
  return sendPlace(
    db,
    entry,
    { table: 'stands', id: standId },
    {
      create: () => api.createStand(clubId, { ...fieldsOf(edit), meshId: derivedMeshId(standId) }),
      update: () => api.updateStand(clubId, standId, fieldsOf(edit)),
      remove: () => api.deleteStand(clubId, standId),
      created: (newer, id) => ({
        key: standKey(clubId, id),
        payload: { ...newer, standId: id, create: false },
      }),
    },
  );
};

const sendProperty = (
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  entry: OutboxEntry<PropertyEdit>,
) => {
  const edit = entry.payload;
  const { propertyId } = edit;
  return sendPlace(
    db,
    entry,
    { table: 'properties', id: propertyId },
    {
      create: () =>
        api.createProperty(clubId, { ...fieldsOf(edit), meshId: derivedMeshId(propertyId) }),
      update: () => api.updateProperty(clubId, propertyId, propertyUpdateOf(fieldsOf(edit))),
      remove: () => api.deleteProperty(clubId, propertyId),
      created: (newer, id) => ({
        key: propertyKey(clubId, id),
        payload: { ...newer, propertyId: id, create: false },
      }),
    },
  );
};

const sendArea = (
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  entry: OutboxEntry<AreaEdit>,
) => {
  const edit = entry.payload;
  return sendPlace(
    db,
    entry,
    { table: 'areas', id: edit.areaId },
    {
      create: () =>
        api.createArea(clubId, { ...fieldsOf(edit), meshId: derivedMeshId(edit.areaId) }),
      update: () => api.updateArea(clubId, edit.areaId, fieldsOf(edit)),
      remove: () => api.deleteArea(clubId, edit.areaId),
      created: (newer, id) => ({
        key: areaKey(clubId, id),
        payload: { ...newer, areaId: id, create: false },
      }),
    },
  );
};

/**
 * Lays every map edit still waiting back over the club as last downloaded, so an edit made
 * offline stays on the map until the cloud has it.
 */
export async function reapplyQueuedEdits(db: SqlDatabase, now: number): Promise<void> {
  for (const entry of await loadOutbox(db, EDIT_KINDS)) {
    if (!entry.clubId) continue;
    if (entry.kind === 'propertyLine') await applyLine(db, entry.clubId, entry.payload as LineEdit);
    else if (entry.kind === 'property')
      await applyProperty(db, entry.clubId, entry.payload as PropertyEdit, now);
    else if (entry.kind === 'stand')
      await applyStand(db, entry.clubId, entry.payload as StandEdit, now);
    else await applyArea(db, entry.clubId, entry.payload as AreaEdit, now);
  }
}

/** The club's line from an app before properties, on the phone: its first property's line. */
async function applyLine(db: SqlDatabase, clubId: string, edit: LineEdit): Promise<void> {
  await db.runAsync(
    `UPDATE properties SET boundary = ? WHERE id =
       (SELECT id FROM properties WHERE club_id = ? AND active = 1
        ORDER BY mesh_id IS NULL, mesh_id LIMIT 1)`,
    JSON.stringify(edit.boundary),
    clubId,
  );
}

/** The tables of the club's places on the phone. */
type PlaceTable = 'properties' | 'stands' | 'areas';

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
 * What refers to a stand or an area on the phone, cleared when it is deleted, as the club API
 * clears its references (club-data deletePlace): a deleted area's stands are left in no area,
 * and check-ins and harvests there keep their record with no place.
 */
const PLACE_REFERENCES: Record<PlaceTable, { column: string; tables: readonly string[] }> = {
  // Nothing on the phone names a property yet (zones and check-ins do from Milestone 16).
  properties: { column: 'property_id', tables: [] },
  stands: { column: 'stand_id', tables: ['check_ins', 'harvests'] },
  areas: { column: 'area_id', tables: ['stands', 'check_ins', 'harvests'] },
};

/** Deletes a stand or an area from the phone, its references cleared first (PLACE_REFERENCES). */
async function deletePlace(
  db: SqlDatabase,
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
async function applyProperty(
  db: SqlDatabase,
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
async function applyStand(
  db: SqlDatabase,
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
 * An area on the phone as edited: saved (a new one with its derived mesh id: localMeshId), or
 * deleted (deletePlace), its stands left in no area.
 */
async function applyArea(
  db: SqlDatabase,
  clubId: string,
  edit: AreaEdit,
  now: number,
): Promise<void> {
  if (edit.delete) return deletePlace(db, 'areas', clubId, edit.areaId);
  const meshId = localMeshId('areas', { clubId, id: edit.areaId, create: edit.create });
  await db.runAsync(
    `INSERT INTO areas (id, club_id, mesh_id, name, boundary, active, updated_at)
     VALUES (?, ?, ${meshId.sql}, ?, ?, 1, ?)
     ON CONFLICT (id) DO UPDATE SET
       name = excluded.name, boundary = excluded.boundary, updated_at = excluded.updated_at`,
    edit.areaId,
    clubId,
    ...meshId.params,
    edit.fields.name,
    JSON.stringify(edit.fields.boundary),
    now,
  );
}
