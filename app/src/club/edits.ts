/**
 * A club admin's map edits in the app: the property line, and adding, moving and renaming stands.
 * Every edit works offline, as a rename does (nameSync.ts): it is saved on the phone at once (so
 * the map shows it) and queued in the club outbox (outbox.ts), each newer edit of the same line
 * or stand replacing the one waiting. The club sync sends the queue through the shared club API
 * client before it downloads the club, and lays any edit still waiting back over what it
 * downloaded. Whether an edit may be saved is the shared rule (propertyLineProblem, checkStand),
 * and the club API checks the admin role again. Members never get here (the editor is admins only).
 */
import {
  ClubApiRequestError,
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
const EDIT_KINDS = ['propertyLine', 'stand'] as const satisfies readonly OutboxKind[];

/** A stand's fields as the editor saves them (what the shared stand schema passed). */
export type StandFields = Pick<StandCreate, 'name' | 'type' | 'lat' | 'lon'>;

type LineEdit = { boundary: Polygon };
type StandEdit = {
  standId: string;
  /** Not in the cloud yet: the club API creates it (its id here is the phone's own). */
  create: boolean;
  fields: StandFields;
};

const lineKey = (clubId: string) => `line:${clubId}`;
const standKey = (clubId: string, standId: string) => `stand:${clubId}:${standId}`;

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
 * Saves a stand on the phone and queues it: a new one (no `standId`) gets the phone's own id
 * until the cloud creates it. A stand still waiting to be created stays a create when it is
 * moved or renamed again. Returns its id here and the outbox key.
 */
export async function queueStand(
  db: SqlDatabase,
  clubId: string,
  stand: { standId?: string | undefined; fields: StandFields },
  now: number,
  newId: () => string = randomUUID,
): Promise<{ standId: string; key: string }> {
  const standId = stand.standId ?? newId();
  const key = standKey(clubId, standId);
  await db.withTransactionAsync(async () => {
    const waiting = await loadOutboxEntry<StandEdit>(db, key);
    const create = stand.standId === undefined || waiting?.payload.create === true;
    const payload: StandEdit = { standId, create, fields: stand.fields };
    await applyStand(db, clubId, payload, now);
    await putInOutbox<StandEdit>(db, { key, kind: 'stand', clubId, payload }, now);
  });
  return { standId, key };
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
      } else {
        await sendStand(db, api, clubId, entry as OutboxEntry<StandEdit>);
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

async function sendStand(
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  entry: OutboxEntry<StandEdit>,
): Promise<void> {
  const { standId, create, fields } = entry.payload;
  if (!create) {
    await api.updateStand(clubId, standId, fields);
    await removeFromOutbox(db, entry);
    return;
  }
  const saved = await api.createStand(clubId, fields);
  if (await removeFromOutbox(db, entry)) return;
  // Moved or renamed again while it was being created: that edit updates the new stand.
  const newer = await loadOutboxEntry<StandEdit>(db, entry.key);
  if (!newer) return;
  await rekeyOutboxEntry<StandEdit>(db, entry.key, {
    key: standKey(clubId, saved.id),
    payload: { ...newer.payload, standId: saved.id, create: false },
  });
}

/**
 * Lays every map edit still waiting back over the club as last downloaded, so an edit made
 * offline stays on the map until the cloud has it.
 */
export async function reapplyQueuedEdits(db: SqlDatabase, now: number): Promise<void> {
  for (const entry of await loadOutbox(db, EDIT_KINDS)) {
    if (!entry.clubId) continue;
    if (entry.kind === 'propertyLine') await applyLine(db, entry.clubId, entry.payload as LineEdit);
    else await applyStand(db, entry.clubId, entry.payload as StandEdit, now);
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
