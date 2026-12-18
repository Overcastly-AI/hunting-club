/**
 * The phone's copy of its clubs (SQLite), so club features work offline. The club's
 * channel key is not here: it lives in secure storage (each club's Club QR link, or for a club
 * admin the key from the club API; sync.ts). Clubs are told apart by id, never by name.
 * the club row in `groups` (with this phone's membership, cached entitlement and any
 * invite still to redeem), and the club's properties, stands and zones with their mesh ids.
 */
import {
  DEFAULT_LOCATION_POLICY,
  pickCurrent,
  type LocationPolicy,
  type MemberRole,
} from '@huntclub/shared';

import { verifiedFeaturesUntil } from './entitlement';
import type { SqlDatabase } from '../db/types';
import { flag } from './clubSnapshot';
import { saveClubMembers } from './members';
import { forgetClubChanges } from './outboxEnd';

export {
  loadClubGround,
  loadClubPlan,
  loadClubStands,
  loadClubZones,
  type ClubGround,
  type ClubPlan,
  type PlanProperty,
  type PlanStand,
  type PlanZone,
} from './clubPlaces';
export {
  loadClubRadio,
  loadRadioClubId,
  radioClubOf,
  saveRadioClubId,
  type ClubRadio,
} from './clubRadio';
export {
  loadAdminClubKeys,
  loadClubJoinLinks,
  loadClubKeyChanges,
  saveClubJoinLink,
  updateAdminClubKeys,
} from './clubSecrets';

/** A club as the Club tab shows it. */
export type LocalClub = {
  id: string;
  name: string;
  role: MemberRole | null;
  /** The account this phone last synced the club as (null before the first sync). */
  memberUserId: string | null;
  /**
   * Club features are open until this moment (ms), from the saved entitlement token as verified
   * on the phone (verifiedFeaturesUntil); null = closed, unknown or not verified.
   */
  featuresUntil: number | null;
  /** Joined on the mesh from a link, not yet added to the roster (needs sign-in + internet). */
  pendingInvite: boolean;
  syncedAt: number | null;
  /** Overdue grace time the club admin set (minutes). */
  graceMinutes: number;
  /** The club's LoRa region code (e.g. US), from its last sync; null before one. */
  region: string | null;
  /** The club's location policy as this phone last learned it (sync, Club QR code, the mesh). */
  locationPolicy: LocationPolicy;
  /** Show my exact location, the hunter's own choice for this club under Zone only. */
  showExact: boolean;
  /** The account that made the club (its `createdBy`, from its last sync); null if not known. */
  createdBy: string | null;
  /** The club's IANA time zone from its last sync (clubTimeZone); none before one, or from before club time zones. */
  timeZone?: string;
};

/** Synced and still on the roster: a club that took this account off keeps only its radio. */
export const syncedOnRoster = (club: LocalClub) => club.syncedAt !== null && club.role !== null;

/**
 * Until name and roster arrive from the cloud, a club joined offline shows the name its Club QR
 * code carries, or this one.
 */
export const UNSYNCED_CLUB_NAME = 'Club';

/**
 * An offline source (a Club QR code, the mesh) may narrow the saved policy to Zone only, or fill
 * one never learned, but never widens it: only the club sync says the club went back to Exact.
 */
const NARROWED_POLICY = `CASE WHEN excluded.location_policy = 'zone' OR groups.location_policy IS NULL
       THEN COALESCE(excluded.location_policy, groups.location_policy)
       ELSE groups.location_policy END`;

/**
 * Saves a club joined from a Club QR code (works offline). Keeps any synced data. The invite
 * waits to be redeemed unless the club is already this account's (`userId`, the signed-in
 * account, if any) by its last sync: a club another account synced on this phone, or one this
 * account is no longer on (markClubLeft), still joins this account. Redeeming is safe for an
 * existing member or admin: the club API answers with their membership unchanged.
 */
export async function saveJoinedClub(
  db: SqlDatabase,
  join: {
    clubId: string;
    /** The club's name as the Club QR code carries it (older codes have none). */
    clubName?: string | undefined;
    /** The club's location policy as the Club QR code carries it (older codes have none). */
    policy?: LocationPolicy | undefined;
    inviteToken: string;
    displayName: string;
    initials: string;
    /** The signed-in account, if any. */
    userId?: string | undefined;
    now: number;
  },
): Promise<void> {
  await db.runAsync(
    `INSERT INTO groups (id, kind, name, pending_invite, pending_display_name,
                         pending_initials, location_policy, updated_at)
     VALUES (?, 'club', ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       pending_invite = CASE WHEN my_role IS NOT NULL AND my_user_id = ? THEN NULL
                             ELSE excluded.pending_invite END,
       pending_display_name = excluded.pending_display_name,
       pending_initials = excluded.pending_initials,
       location_policy = ${NARROWED_POLICY},
       updated_at = excluded.updated_at`,
    join.clubId,
    join.clubName ?? UNSYNCED_CLUB_NAME,
    join.inviteToken,
    join.displayName,
    join.initials,
    join.policy ?? null,
    join.now,
    join.userId ?? null,
  );
}

/**
 * The club no longer lists this phone's account (GET /me/clubs: removed from the roster, or the
 * club is gone), or the hunter left or deleted it. The club stays saved for the radio, but its
 * role, cached entitlement and roster go, so the Club tab never shows a membership the club has
 * ended (and the name is not sent). Its waiting changes and refusal notes go too (outboxEnd.ts).
 */
export async function markClubLeft(db: SqlDatabase, clubId: string): Promise<void> {
  await db.withTransactionAsync(async (tx) => {
    await tx.runAsync(
      `UPDATE groups SET my_role = NULL, subscription_status = NULL, entitlement_token = NULL
       WHERE id = ?`,
      clubId,
    );
    await saveClubMembers(tx, clubId, []);
    // While the club still names this account (my_user_id): its own waiting changes go.
    await forgetClubChanges(tx, clubId);
    // The Club tab falls back from it to a club still on (currentClubOf).
    await tx.runAsync(
      'UPDATE app_state SET current_club_id = NULL WHERE id = 1 AND current_club_id = ?',
      clubId,
    );
  });
}

/** An invite still waiting to be redeemed, with the profile to join as. */
export async function loadPendingInvite(
  db: SqlDatabase,
  clubId: string,
): Promise<{ token: string; displayName: string; initials: string } | null> {
  const row = await db.getFirstAsync<{
    pending_invite: string | null;
    pending_display_name: string | null;
    pending_initials: string | null;
  }>(
    'SELECT pending_invite, pending_display_name, pending_initials FROM groups WHERE id = ?',
    clubId,
  );
  if (!row?.pending_invite || !row.pending_display_name || !row.pending_initials) return null;
  return {
    token: row.pending_invite,
    displayName: row.pending_display_name,
    initials: row.pending_initials,
  };
}

type ClubRow = {
  id: string;
  name: string;
  my_user_id: string | null;
  my_role: MemberRole | null;
  entitlement_token: string | null;
  pending_invite: string | null;
  synced_at: number | null;
  overdue_grace_minutes: number;
  region: string | null;
  location_policy: LocationPolicy | null;
  show_exact_location: number;
  created_by: string | null;
  time_zone: string | null;
};

/** The clubs saved here; `trustedKeys` verify their entitlements (default: the app's own). */
export async function loadClubs(
  db: SqlDatabase,
  trustedKeys?: readonly string[],
): Promise<LocalClub[]> {
  const rows = await db.getAllAsync<ClubRow>(
    `SELECT id, name, my_user_id, my_role, entitlement_token, pending_invite, synced_at,
            overdue_grace_minutes, region, location_policy, show_exact_location, created_by,
            time_zone
     FROM groups WHERE kind = 'club' ORDER BY name, id`,
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    role: r.my_role,
    memberUserId: r.my_user_id,
    featuresUntil: verifiedFeaturesUntil(r.id, r.entitlement_token, trustedKeys),
    pendingInvite: r.pending_invite !== null,
    syncedAt: r.synced_at,
    graceMinutes: r.overdue_grace_minutes,
    region: r.region,
    locationPolicy: r.location_policy ?? DEFAULT_LOCATION_POLICY,
    showExact: r.show_exact_location === 1,
    createdBy: r.created_by,
    ...(r.time_zone ? { timeZone: r.time_zone } : {}),
  }));
}

/**
 * The club's policy heard over the mesh (StandListVersion): narrows to Zone only at once, or
 * fills one never learned; never widens (the club sync does).
 */
export async function saveHeardClubPolicy(
  db: SqlDatabase,
  clubId: string,
  policy: LocationPolicy,
): Promise<void> {
  await db.runAsync(
    `UPDATE groups SET location_policy = ?
     WHERE id = ? AND (? = 'zone' OR location_policy IS NULL)`,
    policy,
    clubId,
    policy,
  );
}

/** Show my exact location for this club (the hunter's own choice; on this phone only). */
export async function saveShowExact(db: SqlDatabase, clubId: string, on: boolean): Promise<void> {
  await db.runAsync('UPDATE groups SET show_exact_location = ? WHERE id = ?', flag(on), clubId);
}

/**
 * The club the Club tab shows (the club switcher, job A19), by id: the one chosen there, or null.
 * Never the radio's (loadRadioClubId): choosing a club to look at changes no channel.
 */
export async function loadCurrentClubId(db: SqlDatabase): Promise<string | null> {
  const row = await db.getFirstAsync<{ current_club_id: string | null }>(
    'SELECT current_club_id FROM app_state WHERE id = 1',
  );
  return row?.current_club_id ?? null;
}

/** Keeps the club the Club tab shows on this phone (works offline). */
export async function saveCurrentClubId(db: SqlDatabase, clubId: string): Promise<void> {
  await db.runAsync('UPDATE app_state SET current_club_id = ? WHERE id = 1', clubId);
}

/** Synced, then taken off its roster (left, deleted): kept on this phone for its radio only. */
export const endedHere = (club: Pick<LocalClub, 'syncedAt' | 'role' | 'pendingInvite'>): boolean =>
  club.syncedAt !== null && club.role === null && !club.pendingInvite;

/**
 * The club the Club tab shows: the one chosen in the switcher while it is still listed for the
 * account, else the club the radio hunts with, else the first, a club still on before one that
 * ended here; null with none. A club left or deleted drops the choice (markClubLeft), so the tab
 * falls back the same way.
 */
export function currentClubOf<T extends LocalClub>(
  visible: readonly T[],
  chosenId: string | null,
  radioId: string | null | undefined,
): T | null {
  const idOf = (club: T) => club.id;
  return (
    visible.find((club) => club.id === chosenId) ??
    pickCurrent(
      visible.filter((club) => !endedHere(club)),
      idOf,
      radioId ?? null,
    ) ??
    pickCurrent(visible, idOf, radioId ?? null) ??
    null
  );
}
