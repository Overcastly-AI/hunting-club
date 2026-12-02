/**
 * A club admin's map edits in the app: the property line, adding, moving and renaming stands, and
 * adding, redrawing, renaming and deleting areas. Every edit works offline, as a rename does (nameSync.ts): it is saved on the phone at once (so
 * the map shows it) and queued in the club outbox (outbox.ts), each newer edit of the same line
 * stand or area replacing the one waiting. The club sync sends the queue through the shared club API
 * client before it downloads the club, and lays any edit still waiting back over what it
 * downloaded. Whether an edit may be saved is the shared rule (propertyLineProblem, checkStand, checkArea),
 * and the club API checks the admin role again. Members never get here (the editor is admins only).
 */
import {
  ClubApiRequestError,
  type AreaCreate,
  type ClubApiClient,
  type Polygon,
  type StandCreate,
  type StandType,
} from '@huntclub/shared';
import { randomUUID } from 'expo-crypto';

import type { SqlDatabase } from '../db/types';
import {
  loadOutbox,
  loadOutboxEntry,
  putInOutbox,
  rekeyOutboxEntry,
  removeFromOutbox,
  type OutboxEntry,
} from './outbox';
import type { OutboxKind } from './outboxKinds';

/** The map edits in the outbox (the name has its own sender, nameSync.ts). */
const EDIT_KINDS = ['propertyLine', 'stand', 'area'] as const satisfies readonly OutboxKind[];

/** A stand's fields as the editor saves them (what the shared stand schema passed). */
export type StandFields = Pick<StandCreate, 'name' | 'type' | 'lat' | 'lon'>;
/** An area's fields as the editor saves them (what the shared area rules passed: checkArea). */
export type AreaFields = Pick<AreaCreate, 'name' | 'boundary'>;

type LineEdit = { boundary: Polygon };
/** Not in the cloud yet: the club API creates it (its id here is the phone's own). */
type Pending = { create: boolean };
type StandEdit = Pending & { standId: string; fields: StandFields };
/**
 * An area's edit: its fields, or a delete. A delete of an area the cloud never had (`create`)
 * is never sent; one made while its create was on the way deletes it once created.
 */
type AreaEdit = Pending &
  ({ areaId: string; fields: AreaFields; delete?: never } | { areaId: string; delete: true });

const lineKey = (clubId: string) => `line:${clubId}`;
const standKey = (clubId: string, standId: string) => `stand:${clubId}:${standId}`;
const areaKey = (clubId: string, areaId: string) => `area:${clubId}:${areaId}`;

/** Saves the club's property line on the phone and queues it for the cloud. */
export async function queuePropertyLine(
  db: SqlDatabase,
  clubId: string,
  boundary: Polygon,
  now: number,
): Promise<string> {
  const key = lineKey(clubId);
  await db.withTransactionAsync(async () => {
    await applyLine(db, clubId, { boundary });
    await putInOutbox<LineEdit>(
      db,
      { key, kind: 'propertyLine', clubId, payload: { boundary } },
      now,
    );
  });
  return key;
}

/**
 * Saves a stand or an area on the phone and queues it under `key(id)`: a new one (no `id`) gets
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

/** Deletes an area from the phone at once and queues the delete for the cloud. */
export async function queueAreaDelete(
  db: SqlDatabase,
  clubId: string,
  areaId: string,
  now: number,
): Promise<string> {
  const { key } = await queuePlace<AreaEdit>(
    db,
    {
      clubId,
      kind: 'area',
      key: (id) => areaKey(clubId, id),
      id: areaId,
      edit: (id, create) => ({ areaId: id, create, delete: true }),
      apply: (edit) => applyArea(db, clubId, edit, now),
    },
    now,
    randomUUID,
  );
  return key;
}

/** The edit is still waiting for the cloud. */
export const isQueued = async (db: SqlDatabase, key: string) =>
  (await loadOutboxEntry(db, key)) !== null;

/**
 * A refusal that sending again will not change (the club API said no: not an admin, a shape it
 * refuses, a club that lapsed), as opposed to no signal or a server hiccup.
 */
const refused = (error: unknown) =>
  error instanceof ClubApiRequestError &&
  error.status >= 400 &&
  error.status < 500 &&
  error.status !== 401 &&
  error.status !== 429;

/**
 * Sends every map edit waiting, oldest first. A sent edit leaves the outbox unless a newer edit
 * of the same thing replaced it meanwhile; a stand the cloud has just created keeps that newer
 * edit as an update under its new id. An edit the club API refuses is dropped (sending it again
 * would be refused too; the next download shows the club as it is). No signal keeps it waiting.
 */
export async function sendQueuedEdits(
  db: SqlDatabase,
  api: ClubApiClient,
): Promise<{ failed: number; refused: number }> {
  let failed = 0;
  let dropped = 0;
  for (const entry of await loadOutbox(db, EDIT_KINDS)) {
    const clubId = entry.clubId;
    if (!clubId) continue;
    try {
      if (entry.kind === 'propertyLine') {
        await api.updateClub(clubId, { boundary: (entry.payload as LineEdit).boundary });
        await removeFromOutbox(db, entry);
      } else if (entry.kind === 'stand') {
        await sendStand(db, api, clubId, entry as OutboxEntry<StandEdit>);
      } else {
        await sendArea(db, api, clubId, entry as OutboxEntry<AreaEdit>);
      }
    } catch (error) {
      if (!refused(error)) {
        failed += 1;
        continue;
      }
      dropped += 1;
      await removeFromOutbox(db, entry);
    }
  }
  return { failed, refused: dropped };
}

/**
 * Sends one stand or area edit: an update, a create, or (an area) a delete; a delete of one the
 * cloud never had is not sent at all. A place the cloud has just created keeps any newer edit
 * made meanwhile (a move, a rename, a delete) as an edit of the new place, under its new id.
 */
async function sendPlace<E extends Pending & { delete?: true }>(
  db: SqlDatabase,
  entry: OutboxEntry<E>,
  send: {
    create: () => Promise<{ id: string }>;
    update: () => Promise<unknown>;
    remove: () => Promise<unknown>;
    /** The newer edit, now of the place the cloud created as `id`, and its key. */
    created: (newer: E, id: string) => { key: string; payload: E };
  },
): Promise<void> {
  const { create } = entry.payload;
  if (entry.payload.delete || !create) {
    if (!create) await (entry.payload.delete ? send.remove() : send.update());
    await removeFromOutbox(db, entry);
    return;
  }
  const saved = await send.create();
  if (await removeFromOutbox(db, entry)) return;
  const newer = await loadOutboxEntry<E>(db, entry.key);
  if (newer) await rekeyOutboxEntry<E>(db, entry.key, send.created(newer.payload, saved.id));
}

const sendStand = (
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  entry: OutboxEntry<StandEdit>,
) => {
  const { standId, fields } = entry.payload;
  return sendPlace(db, entry, {
    create: () => api.createStand(clubId, fields),
    update: () => api.updateStand(clubId, standId, fields),
    remove: () => api.deleteStand(clubId, standId),
    created: (newer, id) => ({
      key: standKey(clubId, id),
      payload: { ...newer, standId: id, create: false },
    }),
  });
};

const sendArea = (
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  entry: OutboxEntry<AreaEdit>,
) => {
  const edit = entry.payload;
  const fields = () => {
    if (edit.delete) throw new Error('an area delete has no fields');
    return edit.fields;
  };
  return sendPlace(db, entry, {
    create: () => api.createArea(clubId, fields()),
    update: () => api.updateArea(clubId, edit.areaId, fields()),
    remove: () => api.deleteArea(clubId, edit.areaId),
    created: (newer, id) => ({
      key: areaKey(clubId, id),
      payload: { ...newer, areaId: id, create: false },
    }),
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
    else if (entry.kind === 'stand')
      await applyStand(db, entry.clubId, entry.payload as StandEdit, now);
    else await applyArea(db, entry.clubId, entry.payload as AreaEdit, now);
  }
}

async function applyLine(db: SqlDatabase, clubId: string, edit: LineEdit): Promise<void> {
  await db.runAsync(
    'UPDATE groups SET boundary = ? WHERE id = ?',
    JSON.stringify(edit.boundary),
    clubId,
  );
}

/** A new stand has no mesh id until the cloud gives it one, so check-in waits for the sync. */
async function applyStand(
  db: SqlDatabase,
  clubId: string,
  edit: StandEdit,
  now: number,
): Promise<void> {
  const { name, type, lat, lon } = edit.fields;
  await db.runAsync(
    `INSERT INTO stands (id, club_id, name, type, lat, lon, active, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)
     ON CONFLICT (id) DO UPDATE SET
       name = excluded.name, type = excluded.type, lat = excluded.lat, lon = excluded.lon,
       updated_at = excluded.updated_at`,
    edit.standId,
    clubId,
    name,
    type satisfies StandType,
    lat,
    lon,
    now,
  );
}

/**
 * An area on the phone as edited: saved (a new one has no mesh id until the cloud gives it one,
 * so check-in waits for the sync), or deleted, its stands left in no area.
 */
async function applyArea(
  db: SqlDatabase,
  clubId: string,
  edit: AreaEdit,
  now: number,
): Promise<void> {
  if (edit.delete) {
    await db.runAsync(
      'UPDATE stands SET area_id = NULL WHERE club_id = ? AND area_id = ?',
      clubId,
      edit.areaId,
    );
    await db.runAsync('DELETE FROM areas WHERE id = ? AND club_id = ?', edit.areaId, clubId);
    return;
  }
  await db.runAsync(
    `INSERT INTO areas (id, club_id, name, boundary, active, updated_at)
     VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT (id) DO UPDATE SET
       name = excluded.name, boundary = excluded.boundary, updated_at = excluded.updated_at`,
    edit.areaId,
    clubId,
    edit.fields.name,
    JSON.stringify(edit.fields.boundary),
    now,
  );
}
