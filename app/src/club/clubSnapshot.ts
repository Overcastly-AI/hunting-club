/** A club sync's download saved on this phone (saveClubSnapshot). */
import {
  clubLocationPolicy,
  type Club,
  type Entitlement,
  type Member,
  type Property,
  type Stand,
  type Zone,
} from '@huntclub/shared';

import type { SqlStatements, SqlDatabase } from '../db/types';
import { saveClubMembers } from './members';

/** What a sync downloads for one club. */
export type ClubSnapshot = {
  club: Club;
  membership: Member;
  properties: readonly Property[];
  stands: readonly Stand[];
  zones: readonly Zone[];
  /** The club's roster (names and roles), for the Members list offline. */
  members: readonly Member[];
  entitlement: Entitlement;
};

const ms = (iso: string | undefined) => (iso ? Date.parse(iso) : null);
/** A yes or no as SQLite keeps it. */
export const flag = (b: boolean) => (b ? 1 : 0);

/**
 * Replaces the club's synced data (one transaction; the invite is cleared). The entitlement token
 * is replaced, but an open entitlement the club API could not sign keeps the token saved (still
 * open until it expires); a closed one clears it.
 */
export async function saveClubSnapshot(
  db: SqlDatabase,
  snap: ClubSnapshot,
  now: number,
): Promise<void> {
  const { club } = snap;
  await db.withTransactionAsync(async (tx) => {
    await saveClubRow(tx, snap, now);
    await saveProperties(tx, club.id, snap.properties);
    await saveZonesAndStands(tx, club.id, snap);
    await saveClubMembers(tx, club.id, snap.members);
  });
}

/** The club's row: its details, this phone's membership and entitlement; the invite cleared. */
async function saveClubRow(tx: SqlStatements, snap: ClubSnapshot, now: number): Promise<void> {
  const { club, membership, entitlement } = snap;
  await tx.runAsync(
    `INSERT INTO groups (id, kind, name, region, overdue_grace_minutes, location_policy,
                           my_user_id, my_role, subscription_status, entitlement_token,
                           synced_at, updated_at, created_by, time_zone)
       VALUES (?, 'club', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         name = excluded.name, region = excluded.region, created_by = excluded.created_by,
         time_zone = excluded.time_zone,
         overdue_grace_minutes = excluded.overdue_grace_minutes,
         location_policy = excluded.location_policy,
         my_user_id = excluded.my_user_id, my_role = excluded.my_role,
         subscription_status = excluded.subscription_status,
         entitlement_token = CASE WHEN ? THEN groups.entitlement_token
                                  ELSE excluded.entitlement_token END,
         synced_at = excluded.synced_at,
         pending_invite = NULL, pending_display_name = NULL, pending_initials = NULL,
         updated_at = excluded.updated_at`,
    club.id,
    club.name,
    club.region,
    club.overdueGraceMinutes,
    clubLocationPolicy(club),
    membership.userId,
    membership.role,
    entitlement.status ?? null,
    entitlement.token ?? null,
    now,
    ms(club.updatedAt) ?? now,
    club.createdBy ?? null,
    club.timeZone ?? null,
    flag(entitlement.featuresUntil !== undefined && entitlement.token === undefined),
  );
}

/** The club's properties as the cloud has them (a line saved before properties goes too). */
async function saveProperties(
  tx: SqlStatements,
  clubId: string,
  properties: readonly Property[],
): Promise<void> {
  await tx.runAsync('DELETE FROM properties WHERE club_id = ?', clubId);
  for (const p of properties) {
    await tx.runAsync(
      `INSERT INTO properties (id, club_id, mesh_id, name, boundary, acreage, active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      p.id,
      clubId,
      p.meshId,
      p.name,
      JSON.stringify(p.boundary),
      p.acreage ?? null,
      flag(p.active),
      Date.parse(p.updatedAt),
    );
  }
}

/** The club's zones and stands as the cloud has them. */
async function saveZonesAndStands(
  tx: SqlStatements,
  clubId: string,
  { zones, stands }: Pick<ClubSnapshot, 'zones' | 'stands'>,
): Promise<void> {
  // A stand's zone is where it stands (placeAt), never stored: `stands.zone_id` stays empty.
  await tx.runAsync('DELETE FROM stands WHERE club_id = ?', clubId);
  await tx.runAsync('DELETE FROM zones WHERE club_id = ?', clubId);
  for (const a of zones) {
    await tx.runAsync(
      `INSERT INTO zones (id, club_id, mesh_id, property_id, name, boundary, notes, active,
                            updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      a.id,
      clubId,
      a.meshId,
      a.propertyId ?? null,
      a.name,
      JSON.stringify(a.boundary),
      a.notes ?? null,
      flag(a.active),
      Date.parse(a.updatedAt),
    );
  }
  for (const s of stands) {
    await tx.runAsync(
      `INSERT INTO stands (id, club_id, mesh_id, name, type, lat, lon, notes, active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      s.id,
      clubId,
      s.meshId,
      s.name,
      s.type,
      s.lat,
      s.lon,
      s.notes ?? null,
      flag(s.active),
      Date.parse(s.updatedAt),
    );
  }
}
