/**
 * A club admin's edits in the app: adding, redrawing, renaming and deleting properties (and
 * typing a property's deeded acreage), adding, moving, renaming and deleting stands, adding,
 * redrawing, renaming and deleting zones, and the club's own details (Edit club: its name, radio
 * region and overdue grace; queueClubDetails). Every edit works offline, as a rename does (nameSync.ts): it is saved on the phone at once (so
 * the map shows it) and queued in the club outbox (outbox.ts), each newer edit of the same line
 * stand or zone replacing the one waiting. The club sync sends the queue through the shared club API
 * client before it downloads the club, and lays any edit still waiting back over what it
 * downloaded. Whether an edit may be saved is the shared rule (checkProperty, checkStand, checkZone),
 * and the club API checks the admin role again. Members never get here (the editor is admins only).
 *
 * A new property, stand or zone gets its id (a UUID) and its mesh id on the phone at once, the mesh
 * id derived from its id by the shared rule (@huntclub/shared meshIds.ts), so a check-in over the
 * mesh can name it before it syncs. Its create proposes both: the club API keeps the id (so a
 * create sent again returns the place as saved, never a second one) and the mesh id unless
 * another place claimed it first; then the sync reports the new mesh id (Renumbered), so a
 * check-in there is announced again under it.
 * An edit the club API refuses is discarded and noted for the hunter (refusals.ts).
 *
 * A member's harvest shared with the club (harvest/clubUpload.ts) waits in the same outbox and is
 * sent here too, with the same refusal handling; it is not a map edit (never laid over a download,
 * never announced to the club as a map change).
 */
import type { MeshIdRenumbering } from '@huntclub/core';
import {
  ClubApiRequestError,
  derivedMeshId,
  propertyUpdateOf,
  type PropertyFields,
  type ZoneCreate,
  type ClubApiClient,
  type ClubDetails,
  type Polygon,
  type StandCreate,
  type StandType,
} from '@huntclub/shared';
import { randomUUID } from 'expo-crypto';

import type { SqlDatabase, SqlStatements, SqlValue } from '../db/types';
import {
  harvestUploadName,
  harvestUploadRefused,
  sendHarvestUpload,
  type HarvestUpload,
} from '../harvest/clubUpload';
import {
  loadOutbox,
  loadOutboxEntry,
  putInOutbox,
  removeFromOutbox,
  replaceOutboxPayload,
  type OutboxEntry,
} from './outbox';
import type { OutboxKind } from './outboxKinds';
import { isRefusal, recordRefusal, type EditKind, type RefusedEdit } from './refusals';

/** The admin's edits in the outbox (the name has its own sender, nameSync.ts). */
const EDIT_KINDS = [
  'propertyLine',
  'property',
  'stand',
  'zone',
  'club',
] as const satisfies readonly EditKind[];
/** What sendQueuedEdits sends: the admin's edits and the member's harvests for the club. */
const SENT_KINDS = [...EDIT_KINDS, 'harvest'] as const satisfies readonly EditKind[];

/** A stand's fields as the editor saves them (what the shared stand schema passed). */
export type StandFields = Pick<StandCreate, 'name' | 'type' | 'lat' | 'lon'>;
/**
 * A zone's fields as the editor saves them (what the shared zone rules passed: checkZone): its
 * name, its shape and the property it is drawn in.
 */
export type ZoneFields = Pick<ZoneCreate, 'name' | 'boundary' | 'propertyId'>;

/** The club's one line, as an app from before properties queued it (still sent if it waits). */
type LineEdit = { boundary: Polygon };
/** The club's own details, all three at once (checkClubDetails passed them). */
type ClubDetailsEdit = { fields: ClubDetails };
/** Not in the cloud yet: the club API creates it, under its id here (sendPlace). */
type Pending = { create: boolean };
/**
 * A stand's or a zone's edit: its fields, or a delete (with its name, for a refusal's note). A
 * delete of a place the cloud never had (`create`) is never sent; one made while its create was
 * on the way deletes it once created.
 */
type Deletable<F> = { fields: F; delete?: never } | { delete: true; name?: string | null };
type StandEdit = Pending & { standId: string } & Deletable<StandFields>;
type ZoneEdit = Pending & { zoneId: string } & Deletable<ZoneFields>;
type PropertyEdit = Pending & { propertyId: string } & Deletable<PropertyFields>;

/** A place edit's fields: never asked of a delete (sendPlace sends a delete without them). */
function fieldsOf<F>(edit: Deletable<F>): F {
  if (edit.delete) throw new Error('a delete has no fields');
  return edit.fields;
}

/**
 * A stand or zone this phone made offline that the club created under a different mesh id than
 * its derived one (another place claimed that first): `from` is the id this phone used on the
 * radio, `to` the club's.
 */
export type Renumbered = {
  clubId: string;
  kind: 'property' | 'stand' | 'zone';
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
  return { stands: of('stand'), zones: of('zone') };
}

/** The club's details: one row per club, each edit replacing the one waiting. */
const clubDetailsKey = (clubId: string) => `club:${clubId}`;
const propertyKey = (clubId: string, propertyId: string) => `property:${clubId}:${propertyId}`;
const standKey = (clubId: string, standId: string) => `stand:${clubId}:${standId}`;
const zoneKey = (clubId: string, zoneId: string) => `zone:${clubId}:${zoneId}`;

/**
 * Saves a property, a stand or a zone on the phone and queues it under `key(id)`: a new one (no `id`) gets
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
    apply: (tx: SqlStatements, edit: E) => Promise<void>;
  },
  now: number,
  newId: () => string,
): Promise<{ id: string; key: string }> {
  const id = place.id ?? newId();
  const key = place.key(id);
  await db.withTransactionAsync(async (tx) => {
    const waiting = await loadOutboxEntry<E>(tx, key);
    const edit = place.edit(id, place.id === undefined || waiting?.payload.create === true);
    await place.apply(tx, edit);
    await putInOutbox<E>(tx, { key, kind: place.kind, clubId: place.clubId, payload: edit }, now);
  });
  return { id, key };
}

/**
 * Saves the club's details on the phone at once (the Club tab, the map and the radio's club show
 * the new name) and queues them for the club, replacing any still waiting. Works offline; the
 * club sync sends them (sendQueuedEdits). Returns the outbox key.
 */
export async function queueClubDetails(
  db: SqlDatabase,
  clubId: string,
  fields: ClubDetails,
  now: number,
): Promise<string> {
  const key = clubDetailsKey(clubId);
  await db.withTransactionAsync(async (tx) => {
    await applyClubDetails(tx, clubId, { fields }, now);
    await putInOutbox<ClubDetailsEdit>(tx, { key, kind: 'club', clubId, payload: { fields } }, now);
  });
  return key;
}

/** The club's details on the phone. */
async function applyClubDetails(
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
      apply: (tx, edit) => applyStand(tx, clubId, edit, now),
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
      apply: (tx, edit) => applyProperty(tx, clubId, edit, now),
    },
    now,
    newId,
  );
  return { propertyId: id, key };
}

/** Saves a zone (new, renamed or redrawn) on the phone and queues it (queuePlace). */
export async function queueZone(
  db: SqlDatabase,
  clubId: string,
  zone: { zoneId?: string | undefined; fields: ZoneFields },
  now: number,
  newId: () => string = randomUUID,
): Promise<{ zoneId: string; key: string }> {
  const { id, key } = await queuePlace<ZoneEdit>(
    db,
    {
      clubId,
      kind: 'zone',
      key: (zoneId) => zoneKey(clubId, zoneId),
      id: zone.zoneId,
      edit: (zoneId, create) => ({ zoneId, create, fields: zone.fields }),
      apply: (tx, edit) => applyZone(tx, clubId, edit, now),
    },
    now,
    newId,
  );
  return { zoneId: id, key };
}

/**
 * Deletes a property, a stand or a zone from the phone at once and queues the delete, with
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
    apply: (tx: SqlStatements, edit: E) => Promise<void>;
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
      apply: (tx, edit) => applyStand(tx, clubId, edit, now),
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
      apply: (tx, edit) => applyProperty(tx, clubId, edit, now),
    },
    now,
  );

/** Deletes a zone from the phone at once and queues the delete for the cloud. */
export const queueZoneDelete = (db: SqlDatabase, clubId: string, zoneId: string, now: number) =>
  queuePlaceDelete<ZoneEdit>(
    db,
    {
      clubId,
      table: 'zones',
      kind: 'zone',
      key: (id) => zoneKey(clubId, id),
      id: zoneId,
      edit: (create, name) => ({ zoneId, create, delete: true, name }),
      apply: (tx, edit) => applyZone(tx, clubId, edit, now),
    },
    now,
  );

/** The id of the place an edit is of. */
const placeIdOf = (edit: StandEdit | ZoneEdit | PropertyEdit) =>
  'standId' in edit ? edit.standId : 'zoneId' in edit ? edit.zoneId : edit.propertyId;

/**
 * The ids of the new properties, stands and zones made on this phone that the cloud does not
 * have yet.
 */
export async function unsyncedPlaceIds(db: SqlDatabase, clubId: string): Promise<Set<string>> {
  const waiting = await loadOutbox(db, ['property', 'stand', 'zone']);
  return new Set(
    waiting.flatMap(({ clubId: club, payload }) => {
      const edit = payload as StandEdit | ZoneEdit | PropertyEdit;
      return club === clubId && edit.create ? [placeIdOf(edit)] : [];
    }),
  );
}

/** The edit is still waiting for the cloud. */
export const isQueued = async (db: SqlDatabase, key: string) =>
  (await loadOutboxEntry(db, key)) !== null;

/**
 * Sends every map edit waiting, oldest first. A sent edit leaves the outbox unless a newer edit
 * of the same thing replaced it meanwhile; a place the cloud has just created keeps that newer
 * edit as an update of it (sendPlace). An edit the club API refuses is discarded, never sent
 * again (it would be refused again; the next download shows the club as it is), and noted for
 * the hunter (refusals.ts). No signal or a server hiccup keeps it waiting. Also returns the new
 * places the club gave another mesh id than the one used here (Renumbered), and the clubs whose
 * map an edit changed (`changed`: the radio says so to the club, core standList.ts).
 */
export async function sendQueuedEdits(
  db: SqlDatabase,
  api: ClubApiClient,
  now: number = Date.now(),
): Promise<SentEdits> {
  let failed = 0;
  let mapChanged = 0;
  let refused = 0;
  let harvests = 0;
  const renumbered: Renumbered[] = [];
  const changed = new Set<string>();
  for (const entry of await loadOutbox(db, SENT_KINDS)) {
    const clubId = entry.clubId;
    if (!clubId) continue;
    try {
      if (entry.kind === 'harvest') {
        // Not a map edit: the club's map did not change.
        await sendHarvestUpload(db, api, clubId, entry as OutboxEntry<HarvestUpload>);
        harvests += 1;
        continue;
      }
      if (entry.kind === 'propertyLine') {
        // The club API saves it as the club's first property's line.
        await api.updateClub(clubId, { boundary: (entry.payload as LineEdit).boundary });
        await removeFromOutbox(db, entry);
      } else if (entry.kind === 'club') {
        // The club's own details: the club update path, as the web's Club settings sends them.
        await api.updateClub(clubId, (entry.payload as ClubDetailsEdit).fields);
        await removeFromOutbox(db, entry);
      } else if (entry.kind === 'property') {
        const ids = await sendProperty(db, api, clubId, entry as OutboxEntry<PropertyEdit>);
        if (ids) renumbered.push({ clubId, kind: 'property', ...ids });
      } else if (entry.kind === 'stand') {
        const ids = await sendStand(db, api, clubId, entry as OutboxEntry<StandEdit>);
        if (ids) renumbered.push({ clubId, kind: 'stand', ...ids });
      } else {
        const ids = await sendZone(db, api, clubId, entry as OutboxEntry<ZoneEdit>);
        if (ids) renumbered.push({ clubId, kind: 'zone', ...ids });
      }
      changed.add(clubId);
    } catch (error) {
      if (!isRefusal(error)) {
        failed += 1;
        if (error instanceof ClubApiRequestError && error.code === 'map_changed') mapChanged += 1;
        continue;
      }
      refused += 1;
      if (entry.kind === 'harvest') harvests += 1;
      // Noted only once discarded: a newer edit of the same thing made meanwhile still goes.
      await db.withTransactionAsync(async (tx) => {
        if (await removeFromOutbox(tx, entry)) {
          await recordRefusal(tx, refusedEdit(entry, clubId), error, now);
          if (entry.kind === 'harvest') await harvestUploadRefused(tx, entry);
        }
      });
    }
  }
  return { failed, mapChanged, refused, harvests, renumbered, changed: [...changed] };
}

/**
 * What a send of the queued edits did: how many failed and wait queued (`mapChanged` of them
 * because the club map moved under them: worth sending again once the club map is downloaded,
 * laid on top of it), how many the club refused, how many harvests the club saved or refused
 * (`harvests`: their rows change), the places renumbered and the clubs changed.
 */
export type SentEdits = {
  failed: number;
  mapChanged: number;
  refused: number;
  harvests: number;
  renumbered: Renumbered[];
  changed: string[];
};

/** What sendQueuedEdits reports when it could not run at all (no signal): one failure. */
export const EDITS_NOT_SENT: SentEdits = {
  failed: 1,
  mapChanged: 0,
  refused: 0,
  harvests: 0,
  renumbered: [],
  changed: [],
};

/** What a refused edit's note says it was: its kind, a delete or not, and its name. */
function refusedEdit(
  entry: OutboxEntry,
  clubId: string,
): Pick<RefusedEdit, 'key' | 'clubId' | 'kind' | 'deleted' | 'name'> {
  const base = { key: entry.key, clubId, kind: entry.kind as EditKind };
  if (entry.kind === 'propertyLine') return { ...base, deleted: false, name: null };
  if (entry.kind === 'harvest') return { ...base, deleted: false, name: harvestUploadName(entry) };
  const edit = entry.payload as StandEdit | ZoneEdit | PropertyEdit | ClubDetailsEdit;
  if ('fields' in edit) return { ...base, deleted: false, name: edit.fields.name };
  return { ...base, deleted: true, name: edit.name ?? null };
}

/**
 * Sends one property, stand or zone edit: an update, a create, or a delete; a delete of one the
 * cloud never had is not sent at all. A create carries the place's id on this phone, which the
 * club keeps: the place is the same everywhere (anything here that names it, a check-in, a zone's
 * property, an edit made later, still does), and a create sent again (a lost response) returns
 * the place as saved instead of making a second one. A newer edit made while the create was on
 * the way (a move, a rename, a delete) stays waiting as an edit of the place the cloud now has.
 * Returns the place's mesh ids when the club created it under another one than this phone used
 * (`from`, its derived id, set here only when no other place here had it: localMeshId).
 */
async function sendPlace<E extends Pending & { delete?: true }>(
  db: SqlDatabase,
  entry: OutboxEntry<E>,
  table: PlaceTable,
  id: string,
  send: {
    create: () => Promise<{ id: string; meshId: number }>;
    update: () => Promise<unknown>;
    remove: () => Promise<unknown>;
  },
): Promise<Pick<Renumbered, 'from' | 'to'> | null> {
  const { create } = entry.payload;
  if (entry.payload.delete || !create) {
    if (!create) await (entry.payload.delete ? send.remove() : send.update());
    await removeFromOutbox(db, entry);
    return null;
  }
  const used = await db.getFirstAsync<{ mesh_id: number | null }>(
    `SELECT mesh_id FROM ${table} WHERE id = ?`,
    id,
  );
  const saved = await send.create();
  const from = used?.mesh_id ?? null;
  const ids = from !== null && from !== saved.meshId ? { from, to: saved.meshId } : null;
  if (await removeFromOutbox(db, entry)) return ids;
  const newer = await loadOutboxEntry<E>(db, entry.key);
  if (newer) await replaceOutboxPayload<E>(db, entry.key, { ...newer.payload, create: false });
  return ids;
}

/**
 * What a create proposes for a place made on this phone: its id here (the club keeps it, and a
 * create sent again returns the place as saved) and the mesh id derived from it.
 */
const proposed = (id: string) => ({ id, meshId: derivedMeshId(id) });

const sendStand = (
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  entry: OutboxEntry<StandEdit>,
) => {
  const edit = entry.payload;
  const { standId } = edit;
  return sendPlace(db, entry, 'stands', standId, {
    create: () => api.createStand(clubId, { ...fieldsOf(edit), ...proposed(standId) }),
    update: () => api.updateStand(clubId, standId, fieldsOf(edit)),
    remove: () => api.deleteStand(clubId, standId),
  });
};

const sendProperty = (
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  entry: OutboxEntry<PropertyEdit>,
) => {
  const edit = entry.payload;
  const { propertyId } = edit;
  return sendPlace(db, entry, 'properties', propertyId, {
    create: () => api.createProperty(clubId, { ...fieldsOf(edit), ...proposed(propertyId) }),
    update: () => api.updateProperty(clubId, propertyId, propertyUpdateOf(fieldsOf(edit))),
    remove: () => api.deleteProperty(clubId, propertyId),
  });
};

/**
 * A zone edit as the club API takes it: without its property, which the club API works out from
 * where the zone lies by the same rule the editor used (zoneHome), so a zone never names a
 * property the club refused or has not got yet.
 */
function cloudZoneFields(edit: Deletable<ZoneFields>) {
  const { propertyId: _whereItLies, ...fields } = fieldsOf(edit);
  return fields;
}

const sendZone = (
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  entry: OutboxEntry<ZoneEdit>,
) => {
  const edit = entry.payload;
  const { zoneId } = edit;
  return sendPlace(db, entry, 'zones', zoneId, {
    create: () => api.createZone(clubId, { ...cloudZoneFields(edit), ...proposed(zoneId) }),
    update: () => api.updateZone(clubId, zoneId, cloudZoneFields(edit)),
    remove: () => api.deleteZone(clubId, zoneId),
  });
};

/**
 * Lays every map edit still waiting back over the club as last downloaded, so an edit made
 * offline stays on the map until the cloud has it.
 */
export async function reapplyQueuedEdits(db: SqlDatabase, now: number): Promise<void> {
  for (const entry of await loadOutbox(db, EDIT_KINDS)) {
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

/** The tables of the club's places on the phone. */
type PlaceTable = 'properties' | 'stands' | 'zones';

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
async function applyProperty(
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
async function applyStand(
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
async function applyZone(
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
