/**
 * A harvest a signed-in member shares with the club also goes to the club API (the shared client's
 * createHarvest), so the web's Harvests page and its CSV list it. Sharing over the radio stays as
 * it is; this is in addition. It works offline: the upload is queued in the club outbox
 * (club/outbox.ts) and the club sync sends it when there is signal (club/edits.ts
 * sendQueuedEdits), as an admin's map edit is. It carries the harvest's own id from this phone, so
 * one sent again (a lost response) is the same harvest in the club, never a second one. One the
 * club API refuses is not sent again: the row says so, and a note says why (club/refusals.ts).
 * Free hunters and party shares never queue anything here, so never call the club API.
 *
 * What it says of where the harvest was follows the share (docs/SPEC.md "Location privacy"):
 * under Zone only the zone alone (unless Add exact spot or Show my exact location), else the
 * stand, the zone and the pin.
 */
import type { ZoneWhere } from '@huntclub/core';
import type { ClubApiClient, HarvestCreate } from '@huntclub/shared';

import { putInOutbox, removeFromOutbox, type OutboxEntry } from '../club/outbox';
import type { SqlDatabase, SqlStatements } from '../db/types';
import { markClubUpload, type LocalHarvest } from './harvests';

/** A harvest waiting for the club: its id here and what the club API is sent. */
export type HarvestUpload = { harvestId: string; fields: HarvestCreate };

/** What a share said of where the harvest was: under Zone only its zone, if any, alone. */
export type SharedPlace = { zoneOnly: boolean; where?: ZoneWhere | undefined };

/** One upload per club and harvest. */
export const harvestUploadKey = (clubId: string, harvestId: string) =>
  `harvest:${clubId}:${harvestId}`;

/** The club's stand or zone with this mesh id on the phone, by its id (the club API's). */
async function placeId(
  db: SqlStatements,
  table: 'stands' | 'zones',
  clubId: string,
  meshId: number | undefined,
): Promise<string | undefined> {
  if (meshId === undefined) return undefined;
  const row = await db.getFirstAsync<{ id: string }>(
    `SELECT id FROM ${table} WHERE club_id = ? AND mesh_id = ?`,
    clubId,
    meshId,
  );
  return row?.id;
}

const opt = <K extends string>(key: K, value: string | undefined) =>
  (value === undefined ? {} : { [key]: value }) as Partial<Record<K, string>>;

/** The harvest as the club API takes it (the shared HarvestCreate), where it was as shared. */
export async function cloudHarvestOf(
  db: SqlStatements,
  clubId: string,
  harvest: LocalHarvest,
  place: SharedPlace,
): Promise<HarvestCreate> {
  const zoneMeshId = place.where?.zoneId;
  const areaId = await placeId(
    db,
    'zones',
    clubId,
    place.zoneOnly ? zoneMeshId : (harvest.zoneMeshId ?? zoneMeshId),
  );
  const exact = place.zoneOnly
    ? {}
    : {
        ...(harvest.pin ? { lat: harvest.pin.lat, lon: harvest.pin.lon } : {}),
        ...opt('standId', await placeId(db, 'stands', clubId, harvest.standMeshId)),
      };
  return {
    id: harvest.id,
    species: harvest.species,
    sex: harvest.sex,
    ...(harvest.notes ? { notes: harvest.notes } : {}),
    shared: true,
    harvestedAt: new Date(harvest.harvestedAt).toISOString(),
    ...exact,
    ...opt('areaId', areaId),
  };
}

/**
 * Queues the harvest for the club as `ownerUserId`'s, the signed-in account that shared it (it
 * shows as waiting for signal until sent). Local only; the club sync sends it with that account's
 * sign-in only. Returns the outbox key.
 */
export async function queueHarvestUpload(
  db: SqlDatabase,
  clubId: string,
  harvest: LocalHarvest,
  place: SharedPlace,
  ownerUserId: string,
  now: number,
): Promise<string> {
  const key = harvestUploadKey(clubId, harvest.id);
  const fields = await cloudHarvestOf(db, clubId, harvest, place);
  await db.withTransactionAsync(async (tx) => {
    const payload: HarvestUpload = { harvestId: harvest.id, fields };
    const upload = { key, kind: 'harvest', clubId, ownerUserId, payload } as const;
    await putInOutbox<HarvestUpload>(tx, upload, now);
    await markClubUpload(tx, harvest.id, 'queued');
  });
  return key;
}

/** Sends one queued harvest; once the club has it, it leaves the outbox and shows as shared. */
export async function sendHarvestUpload(
  db: SqlDatabase,
  api: ClubApiClient,
  clubId: string,
  entry: OutboxEntry<HarvestUpload>,
): Promise<void> {
  await api.createHarvest(clubId, entry.payload.fields);
  await db.withTransactionAsync(async (tx) => {
    if (await removeFromOutbox(tx, entry)) {
      await markClubUpload(tx, entry.payload.harvestId, 'uploaded');
    }
  });
}

/**
 * Uploads dropped from the outbox, never to be sent (their club ended on this phone, or their
 * account was deleted): each harvest is on this phone only again, no longer waiting for signal.
 */
export async function harvestUploadsDropped(
  tx: SqlStatements,
  dropped: readonly OutboxEntry[],
): Promise<void> {
  for (const entry of dropped) {
    if (entry.kind === 'harvest')
      await markClubUpload(tx, (entry.payload as HarvestUpload).harvestId, null);
  }
}

/** The club refused the upload (the outbox's refusal path): the row says so. */
export const harvestUploadRefused = (tx: SqlStatements, entry: OutboxEntry) =>
  markClubUpload(tx, (entry.payload as HarvestUpload).harvestId, 'refused');

/** The harvest's species, for the refusal's note ("Harvest “Deer” not saved"). */
export const harvestUploadName = (entry: OutboxEntry) =>
  (entry.payload as HarvestUpload).fields.species;
