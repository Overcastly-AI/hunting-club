/**
 * Sending the club outbox (edits.ts) through the club API: a club admin's map and club edits,
 * and a member's harvests shared with the club. A refused one is discarded and noted.
 */
import {
  ClubApiRequestError,
  derivedMeshId,
  propertyUpdateOf,
  type ClubApiClient,
} from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';
import {
  harvestUploadName,
  harvestUploadRefused,
  sendHarvestUpload,
  type HarvestUpload,
} from '../harvest/clubUpload';
import {
  SENT_KINDS,
  fieldsOf,
  type ClubDetailsEdit,
  type Deletable,
  type LineEdit,
  type Pending,
  type PlaceTable,
  type PropertyEdit,
  type Renumbered,
  type StandEdit,
  type ZoneEdit,
  type ZoneFields,
} from './editTypes';
import {
  loadOutbox,
  loadOutboxEntry,
  removeFromOutbox,
  replaceOutboxPayload,
  type OutboxEntry,
} from './outbox';
import { isRefusal, recordRefusal, type EditKind, type RefusedEdit } from './refusals';

/**
 * Sends every map edit waiting, oldest first. A sent edit leaves the outbox unless a newer edit
 * of the same thing replaced it meanwhile; a place the cloud has just created keeps that newer
 * edit as an update of it (sendPlace). An edit the club API refuses is discarded, never sent
 * again (it would be refused again; the next download shows the club as it is), and noted for
 * the hunter (refusals.ts). No signal or a server hiccup keeps it waiting. Only the changes of
 * `userId` (the signed-in account, whose token sends them) go; another account's wait for it
 * (outbox.ts). Also returns the new
 * places the club gave another mesh id than the one used here (Renumbered), and the clubs whose
 * map an edit changed (`changed`: the radio says so to the club, core standList.ts).
 */
export async function sendQueuedEdits(
  db: SqlDatabase,
  api: ClubApiClient,
  userId: string,
  now: number = Date.now(),
): Promise<SentEdits> {
  let failed = 0;
  let mapChanged = 0;
  let refused = 0;
  let harvests = 0;
  const renumbered: Renumbered[] = [];
  const changed = new Set<string>();
  for (const entry of await loadOutbox(db, SENT_KINDS, userId)) {
    const clubId = entry.clubId;
    if (!clubId) continue;
    try {
      if (entry.kind === 'harvest') {
        // Not a map edit: the club's map did not change.
        await sendHarvestUpload(db, api, clubId, entry as OutboxEntry<HarvestUpload>);
        harvests += 1;
        continue;
      }
      const ids = await sendMapEdit(db, api, clubId, entry);
      if (ids) renumbered.push(ids);
      changed.add(clubId);
    } catch (error) {
      if (!isRefusal(error)) {
        failed += 1;
        if (error instanceof ClubApiRequestError && error.code === 'map_changed') mapChanged += 1;
        continue;
      }
      refused += 1;
      if (entry.kind === 'harvest') harvests += 1;
      await discardRefused(db, entry, clubId, error, now);
    }
  }
  return { failed, mapChanged, refused, harvests, renumbered, changed: [...changed] };
}

/** Sends one map or club edit; returns the place the club renumbered, if it did. */
async function sendMapEdit(
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  entry: OutboxEntry,
): Promise<Renumbered | null> {
  if (entry.kind === 'propertyLine') {
    // The club API saves it as the club's first property's line.
    await api.updateClub(clubId, { boundary: (entry.payload as LineEdit).boundary });
    await removeFromOutbox(db, entry);
    return null;
  }
  if (entry.kind === 'club') {
    // The club's own details: the club update path, as the web's Club settings sends them.
    await api.updateClub(clubId, (entry.payload as ClubDetailsEdit).fields);
    await removeFromOutbox(db, entry);
    return null;
  }
  if (entry.kind === 'property') {
    const ids = await sendProperty(db, api, clubId, entry as OutboxEntry<PropertyEdit>);
    return ids ? { clubId, kind: 'property', ...ids } : null;
  }
  if (entry.kind === 'stand') {
    const ids = await sendStand(db, api, clubId, entry as OutboxEntry<StandEdit>);
    return ids ? { clubId, kind: 'stand', ...ids } : null;
  }
  const ids = await sendZone(db, api, clubId, entry as OutboxEntry<ZoneEdit>);
  return ids ? { clubId, kind: 'zone', ...ids } : null;
}

/** A refused edit leaves the outbox; noted only once discarded (a newer edit of it still goes). */
async function discardRefused(
  db: SqlDatabase,
  entry: OutboxEntry,
  clubId: string,
  error: ClubApiRequestError,
  now: number,
): Promise<void> {
  await db.withTransactionAsync(async (tx) => {
    if (await removeFromOutbox(tx, entry)) {
      await recordRefusal(tx, refusedEdit(entry, clubId), error, now);
      if (entry.kind === 'harvest') await harvestUploadRefused(tx, entry);
    }
  });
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
