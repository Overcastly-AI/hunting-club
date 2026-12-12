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
import type { ClubDetails, PropertyFields } from '@huntclub/shared';
import { randomUUID } from 'expo-crypto';

import type { SqlDatabase, SqlStatements } from '../db/types';
import { applyClubDetails, applyProperty, applyStand, applyZone } from './editApply';
import {
  clubDetailsKey,
  placeIdOf,
  propertyKey,
  standKey,
  zoneKey,
  type ClubDetailsEdit,
  type Pending,
  type PlaceTable,
  type PropertyEdit,
  type Renumbered,
  type StandEdit,
  type StandFields,
  type ZoneEdit,
  type ZoneFields,
} from './editTypes';
import { loadOutbox, loadOutboxEntry, putInOutbox } from './outbox';
import type { OutboxKind } from './outboxKinds';

export { reapplyQueuedEdits } from './editApply';
export { EDITS_NOT_SENT, sendQueuedEdits, type SentEdits } from './editSend';
export type { Renumbered, StandFields, ZoneFields } from './editTypes';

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
