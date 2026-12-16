import type { ZoneWhere } from '@huntclub/core';
import type { HarvestSex } from '@huntclub/shared';
import {
  CHECK_IN_MODE_BY_KEY,
  CHECK_IN_MODE_KEYS,
  type CheckInMode,
  type LatLon,
} from '@huntclub/mesh';

import type { SqlDatabase, SqlStatements } from '../db/types';
import { AUDIENCES } from '../domain/audience';

/** Who a harvest is shared with (the `harvests.shared_with` column's values). */
export const SHARE_TARGETS = ['none', ...AUDIENCES] as const;
export type SharedWith = (typeof SHARE_TARGETS)[number];

/**
 * Where a harvest shared with the club is on its way to the club API (clubUpload.ts), for the web's
 * Harvests page (the `harvests.club_upload` column's values): waiting for signal, saved by the
 * club, or refused by it (never sent again). None for a free hunter or a party share.
 */
export const CLUB_UPLOADS = ['queued', 'uploaded', 'refused'] as const;
export type ClubUpload = (typeof CLUB_UPLOADS)[number];

/** A harvest in this phone's log. Private unless shared. */
export type LocalHarvest = {
  id: string;
  species: string;
  sex: HarvestSex;
  pin?: LatLon;
  placeMode?: CheckInMode;
  placeLabel?: string;
  standMeshId?: number;
  zoneMeshId?: number;
  /** Its property and zone when logged (`HarvestSharer.whereToKeep`): what a zone-only share sends. */
  where?: ZoneWhere;
  notes?: string;
  sharedWith: SharedWith;
  sharedAt?: number;
  /** Its upload to the club (signed-in members of a club with its plan on): none otherwise. */
  clubUpload?: ClubUpload;
  /** The HarvestShare message id its first share went out under: a retry sends it again. */
  shareMessageId?: number;
  harvestedAt: number;
};

/** Free users have no account; their own records use this member id. */
export const SELF_MEMBER_ID = 'self';

type Row = {
  id: string;
  species: string;
  sex: HarvestSex | null;
  lat: number | null;
  lon: number | null;
  place_mode: keyof typeof CHECK_IN_MODE_BY_KEY | null;
  place_label: string | null;
  stand_mesh_id: number | null;
  zone_mesh_id: number | null;
  where_logged: 0 | 1;
  where_property_mesh_id: number | null;
  where_zone_mesh_id: number | null;
  notes: string | null;
  shared_with: SharedWith;
  shared_at: number | null;
  club_upload: ClubUpload | null;
  share_message_id: number | null;
  harvested_at: number;
};

const opt = <K extends string, V>(key: K, value: V | null | undefined) =>
  (value === null || value === undefined ? {} : { [key]: value }) as Partial<Record<K, V>>;

function fromRow(r: Row): LocalHarvest {
  return {
    id: r.id,
    species: r.species,
    sex: r.sex ?? 'unknown',
    ...(r.lat !== null && r.lon !== null ? { pin: { lat: r.lat, lon: r.lon } } : {}),
    ...opt('placeMode', r.place_mode === null ? null : CHECK_IN_MODE_BY_KEY[r.place_mode]),
    ...opt('placeLabel', r.place_label),
    ...opt('standMeshId', r.stand_mesh_id),
    ...opt('zoneMeshId', r.zone_mesh_id),
    ...(r.where_logged
      ? {
          where: {
            ...opt('propertyId', r.where_property_mesh_id),
            ...opt('zoneId', r.where_zone_mesh_id),
          },
        }
      : {}),
    ...opt('notes', r.notes),
    sharedWith: r.shared_with,
    ...opt('sharedAt', r.shared_at),
    ...opt('clubUpload', r.club_upload),
    ...opt('shareMessageId', r.share_message_id),
    harvestedAt: r.harvested_at,
  };
}

/** A version 4 UUID made by SQLite (works with no radio and no crypto module). */
const SQL_UUID = `lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' ||
  substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (abs(random()) % 4), 1) ||
  substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))`;

export type NewHarvest = Omit<LocalHarvest, 'id' | 'clubUpload' | 'shareMessageId'>;

/** Saves a new harvest and returns its id. */
export async function insertHarvest(db: SqlDatabase, h: NewHarvest, now: number): Promise<string> {
  const row = await db.getFirstAsync<{ id: string }>(
    `INSERT INTO harvests
       (id, member_id, species, sex, lat, lon, place_mode, place_label, stand_mesh_id, zone_mesh_id,
        where_logged, where_property_mesh_id, where_zone_mesh_id,
        notes, shared_with, shared_at, harvested_at, updated_at)
     VALUES (${SQL_UUID}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
    SELF_MEMBER_ID,
    h.species,
    h.sex,
    h.pin?.lat ?? null,
    h.pin?.lon ?? null,
    h.placeMode === undefined ? null : CHECK_IN_MODE_KEYS[h.placeMode],
    h.placeLabel ?? null,
    h.standMeshId ?? null,
    h.zoneMeshId ?? null,
    h.where ? 1 : 0,
    h.where?.propertyId ?? null,
    h.where?.zoneId ?? null,
    h.notes ?? null,
    h.sharedWith,
    h.sharedAt ?? null,
    h.harvestedAt,
    now,
  );
  if (!row) throw new Error('Harvest was not saved');
  return row.id;
}

export async function markShared(
  db: SqlDatabase,
  id: string,
  sharedWith: SharedWith,
  at: number,
): Promise<void> {
  await db.runAsync(
    `UPDATE harvests SET shared_with = ?, shared_at = ?, updated_at = ? WHERE id = ?`,
    sharedWith,
    sharedWith === 'none' ? null : at,
    at,
    id,
  );
}

/** Keeps the message id the harvest's first share went out under (a later try reuses it). */
export async function keepShareMessageId(
  db: SqlStatements,
  id: string,
  messageId: number,
): Promise<void> {
  await db.runAsync(
    'UPDATE harvests SET share_message_id = ? WHERE id = ? AND share_message_id IS NULL',
    messageId,
    id,
  );
}

/** Notes where the harvest's upload to the club is (clubUpload.ts). */
export async function markClubUpload(
  db: SqlStatements,
  id: string,
  /** null: never reaches the club (its upload was dropped); the harvest is on this phone only. */
  upload: ClubUpload | null,
): Promise<void> {
  await db.runAsync('UPDATE harvests SET club_upload = ? WHERE id = ?', upload, id);
}

/** Our own harvests, newest first. */
export async function listHarvests(db: SqlDatabase): Promise<LocalHarvest[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT id, species, sex, lat, lon, place_mode, place_label, stand_mesh_id, zone_mesh_id,
            where_logged, where_property_mesh_id, where_zone_mesh_id, notes, shared_with, shared_at,
            club_upload, share_message_id, harvested_at
     FROM harvests WHERE member_id = ? ORDER BY harvested_at DESC, id`,
    SELF_MEMBER_ID,
  );
  return rows.map(fromRow);
}
