/**
 * The phone's copy of its clubs (SQLite), so club features work offline. The club's
 * channel key is not here: it lives in secure storage (each club's Club QR link, or for a club
 * admin the key from the club API; sync.ts). Clubs are told apart by id, never by name.
 * the club row in `groups` (with this phone's membership, cached entitlement and any
 * invite still to redeem), and the club's properties, stands and zones with their mesh ids.
 */
import { type ChannelSet, clubChannelSet, decodeJoinUrl } from '@huntclub/mesh';
import {
  DEFAULT_LOCATION_POLICY,
  clubLocationPolicy,
  pickCurrent,
  takeTurns,
  type TakeTurns,
  type Zone,
  type Club,
  type Entitlement,
  type LocationPolicy,
  type Member,
  type MemberRole,
  type Polygon,
  type Property,
  type Stand,
  type StandType,
} from '@huntclub/shared';

import type { ClubProperty, ClubZone, ClubStand } from '../checkin/placement';
import { verifiedFeaturesUntil } from './entitlement';
import type { SqlDatabase } from '../db/types';
import { renumberingOf, unsyncedPlaceIds, type Renumbered } from './edits';
import { saveClubMembers } from './members';
import type { RadioClub } from '../radio/RadioServices';
import { SECURE_KEYS, type SecureKey, type SecureStorage } from '../storage/secure';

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
};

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

/**
 * Until name and roster arrive from the cloud, a club joined offline shows the name its Club QR
 * code carries, or this one.
 */
export const UNSYNCED_CLUB_NAME = 'Club';

const ms = (iso: string | undefined) => (iso ? Date.parse(iso) : null);
const flag = (b: boolean) => (b ? 1 : 0);
/** A shape as saved on the phone (GeoJSON text), or null. */
const parsePolygon = (json: string | null) => (json ? (JSON.parse(json) as Polygon | null) : null);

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
 * club is gone). The club stays saved for the radio, but its role, cached entitlement and roster
 * go, so the Club tab never shows a membership the club has ended (and the name is not sent).
 */
export async function markClubLeft(db: SqlDatabase, clubId: string): Promise<void> {
  await db.withTransactionAsync(async (tx) => {
    await tx.runAsync(
      `UPDATE groups SET my_role = NULL, subscription_status = NULL, entitlement_token = NULL
       WHERE id = ?`,
      clubId,
    );
    await saveClubMembers(tx, clubId, []);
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
  const { club, membership, entitlement } = snap;
  await db.withTransactionAsync(async (tx) => {
    await tx.runAsync(
      `INSERT INTO groups (id, kind, name, region, overdue_grace_minutes, location_policy,
                           my_user_id, my_role, subscription_status, entitlement_token,
                           synced_at, updated_at, created_by)
       VALUES (?, 'club', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET
         name = excluded.name, region = excluded.region, created_by = excluded.created_by,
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
      flag(entitlement.featuresUntil !== undefined && entitlement.token === undefined),
    );
    // The club's properties as the cloud has them (a line saved before properties goes too).
    await tx.runAsync('DELETE FROM properties WHERE club_id = ?', club.id);
    for (const p of snap.properties) {
      await tx.runAsync(
        `INSERT INTO properties (id, club_id, mesh_id, name, boundary, acreage, active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        p.id,
        club.id,
        p.meshId,
        p.name,
        JSON.stringify(p.boundary),
        p.acreage ?? null,
        flag(p.active),
        Date.parse(p.updatedAt),
      );
    }
    // A stand's zone is where it stands (placeAt), never stored: `stands.zone_id` stays empty.
    await tx.runAsync('DELETE FROM stands WHERE club_id = ?', club.id);
    await tx.runAsync('DELETE FROM zones WHERE club_id = ?', club.id);
    for (const a of snap.zones) {
      await tx.runAsync(
        `INSERT INTO zones (id, club_id, mesh_id, property_id, name, boundary, notes, active,
                            updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        a.id,
        club.id,
        a.meshId,
        a.propertyId ?? null,
        a.name,
        JSON.stringify(a.boundary),
        a.notes ?? null,
        flag(a.active),
        Date.parse(a.updatedAt),
      );
    }
    for (const s of snap.stands) {
      await tx.runAsync(
        `INSERT INTO stands (id, club_id, mesh_id, name, type, lat, lon, notes, active, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        s.id,
        club.id,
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
    await saveClubMembers(tx, club.id, snap.members);
  });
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
};

/** The clubs saved here; `trustedKeys` verify their entitlements (default: the app's own). */
export async function loadClubs(
  db: SqlDatabase,
  trustedKeys?: readonly string[],
): Promise<LocalClub[]> {
  const rows = await db.getAllAsync<ClubRow>(
    `SELECT id, name, my_user_id, my_role, entitlement_token, pending_invite, synced_at,
            overdue_grace_minutes, region, location_policy, show_exact_location, created_by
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

/** The club's active properties with mesh ids: where a point is (placeAt), on the phone. */
export async function loadClubProperties(db: SqlDatabase, clubId: string): Promise<ClubProperty[]> {
  const rows = await db.getAllAsync<{ meshId: number; name: string; boundary: string }>(
    `SELECT mesh_id AS meshId, name, boundary FROM properties
     WHERE club_id = ? AND active = 1 AND mesh_id IS NOT NULL ORDER BY mesh_id`,
    clubId,
  );
  return rows.flatMap(({ boundary, ...property }) => {
    const shape = parsePolygon(boundary);
    return shape ? [{ ...property, boundary: shape }] : [];
  });
}

/** Active stands with mesh ids, in the shape check-in and the board use. */
export async function loadClubStands(db: SqlDatabase, clubId: string): Promise<ClubStand[]> {
  const rows = await db.getAllAsync<{
    mesh_id: number;
    name: string;
    type: StandType;
    lat: number;
    lon: number;
  }>(
    `SELECT mesh_id, name, type, lat, lon FROM stands
     WHERE club_id = ? AND active = 1 AND mesh_id IS NOT NULL ORDER BY name`,
    clubId,
  );
  return rows.map((r) => ({
    meshId: r.mesh_id,
    name: r.name,
    type: r.type,
    position: { lat: r.lat, lon: r.lon },
  }));
}

export async function loadClubZones(db: SqlDatabase, clubId: string): Promise<ClubZone[]> {
  const rows = await db.getAllAsync<{ meshId: number; name: string; boundary: string | null }>(
    `SELECT mesh_id AS meshId, name, boundary FROM zones
     WHERE club_id = ? AND active = 1 AND mesh_id IS NOT NULL ORDER BY name`,
    clubId,
  );
  return rows.map(({ boundary, ...zone }) => {
    const shape = parsePolygon(boundary);
    return shape ? { ...zone, boundary: shape } : zone;
  });
}

/** A stand as the club map editor shows it: every one, a new one not synced yet too. */
export type PlanStand = {
  id: string;
  name: string;
  type: StandType;
  lat: number;
  lon: number;
  /** In the cloud (a new one made here waits for signal; check-in can use it either way). */
  synced: boolean;
};

/**
 * A property as the club's maps draw it: its name, its line and the deeded acreage typed for it
 * (none: the line's), a new one not synced yet too.
 */
export type PlanProperty = {
  id: string;
  /** Its mesh id, once the cloud gave it one (none for one made here without signal). */
  meshId?: number;
  name: string;
  boundary: Polygon;
  acreage?: number;
  /** In the cloud (a new one made here waits for signal). */
  synced: boolean;
};

/** A zone as the club's maps draw it: every one with an outline, a new one not synced yet too. */
export type PlanZone = {
  id: string;
  /** Its mesh id, once the cloud gave it one (none for one made here without signal). */
  meshId?: number;
  name: string;
  boundary: Polygon;
  /** The property it belongs to (none for an area synced from before zones until the next sync). */
  propertyId?: string;
  /** In the cloud (a new one made here waits for signal; check-in can use it either way). */
  synced: boolean;
};

/**
 * The club's ground on every member's Map tab: its properties (first first: the lowest mesh id,
 * a new one not synced yet last) and its zones (read only).
 */
export type ClubGround = { properties: PlanProperty[]; zones: PlanZone[] };

/** What the club map editor draws: the properties, the zones and the stands. */
export type ClubPlan = ClubGround & { stands: PlanStand[] };

const meshIdOf = (meshId: number | null) => (meshId === null ? {} : { meshId });

/** The club's properties and zones as saved on this phone (works offline). */
export async function loadClubGround(db: SqlDatabase, clubId: string): Promise<ClubGround> {
  const [properties, zones, unsynced] = await Promise.all([
    db.getAllAsync<{
      id: string;
      mesh_id: number | null;
      name: string;
      boundary: string;
      acreage: number | null;
    }>(
      `SELECT id, mesh_id, name, boundary, acreage FROM properties
       WHERE club_id = ? AND active = 1 ORDER BY mesh_id IS NULL, mesh_id, name`,
      clubId,
    ),
    db.getAllAsync<{
      id: string;
      mesh_id: number | null;
      name: string;
      boundary: string | null;
      property_id: string | null;
    }>(
      `SELECT id, mesh_id, name, boundary, property_id FROM zones
       WHERE club_id = ? AND active = 1 ORDER BY name`,
      clubId,
    ),
    unsyncedPlaceIds(db, clubId),
  ]);
  return {
    properties: properties.flatMap(({ boundary, acreage, mesh_id, ...property }) => {
      const shape = parsePolygon(boundary);
      if (!shape) return [];
      const acres = acreage === null ? {} : { acreage };
      return [
        {
          ...property,
          ...meshIdOf(mesh_id),
          boundary: shape,
          ...acres,
          synced: !unsynced.has(property.id),
        },
      ];
    }),
    zones: zones.flatMap(({ boundary, mesh_id, property_id, ...zone }) => {
      const shape = parsePolygon(boundary);
      if (!shape) return [];
      const home = property_id === null ? {} : { propertyId: property_id };
      return [
        {
          ...zone,
          ...meshIdOf(mesh_id),
          ...home,
          boundary: shape,
          synced: !unsynced.has(zone.id),
        },
      ];
    }),
  };
}

export async function loadClubPlan(db: SqlDatabase, clubId: string): Promise<ClubPlan> {
  const [ground, stands, unsynced] = await Promise.all([
    loadClubGround(db, clubId),
    db.getAllAsync<Omit<PlanStand, 'synced'>>(
      `SELECT id, name, type, lat, lon FROM stands
       WHERE club_id = ? AND active = 1 ORDER BY name`,
      clubId,
    ),
    unsyncedPlaceIds(db, clubId),
  ]);
  return {
    ...ground,
    stands: stands.map((stand) => ({ ...stand, synced: !unsynced.has(stand.id) })),
  };
}

/** Club id to a secret, kept as one JSON entry in the keystore. Never log the values. */
type ClubSecrets = Record<string, string>;

async function loadClubSecrets(
  secrets: Pick<SecureStorage, 'get'>,
  key: SecureKey,
): Promise<ClubSecrets> {
  const saved = await secrets.get(key);
  return saved ? (JSON.parse(saved) as ClubSecrets) : {};
}

async function saveClubSecrets(
  secrets: Pick<SecureStorage, 'set' | 'delete'>,
  key: SecureKey,
  values: ClubSecrets,
): Promise<void> {
  if (Object.keys(values).length === 0) await secrets.delete(key);
  else await secrets.set(key, JSON.stringify(values));
}

/** Each keystore entry of club secrets changes one update at a time (updateClubSecrets). */
const clubSecretsTurns = new Map<SecureKey, TakeTurns>();

/**
 * Changes one keystore entry of club secrets: reads it with `load`, applies `change`, writes it
 * back. Updates of the same entry take turns, so one never writes back values it read before
 * another's change (two Club QR scans at once both stay; a scan while a sync waits on the network
 * keeps its admin-key removal). `change` runs while the entry is held: never wait on the network
 * in it, nor update the same entry (it would wait for itself).
 */
async function updateClubSecrets(
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  key: SecureKey,
  load: (secrets: Pick<SecureStorage, 'get'>) => Promise<ClubSecrets>,
  change: (values: ClubSecrets) => void,
): Promise<void> {
  let inTurn = clubSecretsTurns.get(key);
  if (!inTurn) clubSecretsTurns.set(key, (inTurn = takeTurns()));
  await inTurn(async () => {
    const values = await load(secrets);
    change(values);
    await saveClubSecrets(secrets, key, values);
  });
}

/** Club id to radio key (base64, as the club API sends it). Keystore only; never log it. */
export type AdminClubKeys = ClubSecrets;

/** The radio keys the club API gave this phone's account as a club admin (sync.ts). */
export const loadAdminClubKeys = (secrets: Pick<SecureStorage, 'get'>): Promise<AdminClubKeys> =>
  loadClubSecrets(secrets, SECURE_KEYS.clubAdminKeys);

/**
 * Changes the saved admin club keys (sync.ts, and a Club QR scan that replaces one). Every writer
 * of them goes through here (updateClubSecrets). `change` must not wait on the network.
 */
export const updateAdminClubKeys = (
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  change: (keys: AdminClubKeys) => void,
): Promise<void> =>
  updateClubSecrets(secrets, SECURE_KEYS.clubAdminKeys, loadAdminClubKeys, change);

/** The Club QR code link of a club's channels, decoded; undefined for anything else. */
function clubLinkOf(link: string): { clubId: string; channelSet: ChannelSet } | undefined {
  const parsed = decodeJoinUrl(link);
  return parsed.target.kind === 'club'
    ? { clubId: parsed.target.clubId, channelSet: parsed.channelSet }
    : undefined;
}

/**
 * Club id to the Club QR code link scanned for it (each holds that club's channel key). A link
 * saved before links were kept per club (the last one scanned) counts for its own club.
 */
export async function loadClubJoinLinks(secrets: Pick<SecureStorage, 'get'>): Promise<ClubSecrets> {
  const [links, legacy] = await Promise.all([
    loadClubSecrets(secrets, SECURE_KEYS.clubJoinLinks),
    secrets.get(SECURE_KEYS.legacyClubJoinLink),
  ]);
  const legacyClub = legacy ? clubLinkOf(legacy) : undefined;
  if (legacy && legacyClub && !(legacyClub.clubId in links)) links[legacyClub.clubId] = legacy;
  return links;
}

/**
 * Saves a club's Club QR code link next to the other clubs' (joining one club never drops
 * another's channels), and moves an older single link in with them.
 *
 * The scanned link is that club's newest key on this phone, so it replaces the club's saved
 * admin key (which would otherwise win in savedClubChannels): after a Reset club key, an account
 * no longer an admin (whose saved key no sync refreshes or deletes) or an admin scanning before
 * their next sync gets back on the club radio from the new code. The club never goes without
 * channels (the link takes the key's place), and an admin's next sync brings the club API's key.
 */
export async function saveClubJoinLink(
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
  clubId: string,
  link: string,
): Promise<void> {
  // The older single link is moved in with the others (loadClubJoinLinks) before it goes.
  await updateClubSecrets(secrets, SECURE_KEYS.clubJoinLinks, loadClubJoinLinks, (links) => {
    links[clubId] = link;
  });
  await secrets.delete(SECURE_KEYS.legacyClubJoinLink);
  await updateAdminClubKeys(secrets, (keys) => {
    delete keys[clubId];
  });
}

/**
 * Every club's channels saved on this phone: an admin's key from the club API (fresh from the
 * last sync, so a reset key is followed), else that club's own Club QR link.
 */
async function savedClubChannels(
  secrets: Pick<SecureStorage, 'get'>,
): Promise<{ clubId: string; channelSet: ChannelSet }[]> {
  const [links, adminKeys] = await Promise.all([
    loadClubJoinLinks(secrets),
    loadAdminClubKeys(secrets),
  ]);
  const saved = Object.entries(adminKeys).map(([clubId, key]) => ({
    clubId,
    channelSet: clubChannelSet(key),
  }));
  for (const [clubId, link] of Object.entries(links)) {
    const club = clubLinkOf(link);
    if (club?.clubId === clubId && !(clubId in adminKeys)) saved.push(club);
  }
  return saved;
}

/** The club picked for the radio (joined last, or chosen on the Club tab), by id; or null. */
export async function loadRadioClubId(db: SqlDatabase): Promise<string | null> {
  const row = await db.getFirstAsync<{ radio_club_id: string | null }>(
    'SELECT radio_club_id FROM app_state WHERE id = 1',
  );
  return row?.radio_club_id ?? null;
}

export async function saveRadioClubId(db: SqlDatabase, clubId: string): Promise<void> {
  await db.runAsync('UPDATE app_state SET radio_club_id = ? WHERE id = 1', clubId);
}

/**
 * The club the radio hunts with, of those listed for the account: the one picked by id if it is
 * listed, else the first (clubs list by name, then id, so the same one every time). Never by
 * name: two clubs can share one.
 */
export function radioClubOf<T extends { id: string }>(
  visible: readonly T[],
  pickedId: string | null,
): T | undefined {
  return pickCurrent(visible, (club) => club.id, pickedId);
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

/** What the radio uses of the clubs: the account's club, and channels it must never use. */
export type ClubRadio = {
  club: RadioClub | null;
  /** The saved channels of every club hidden from the account. */
  hiddenClubChannels: ChannelSet[];
};

/**
 * What the radio services need, from the clubs listed for the signed-in account
 * (clubsForAccount): the radio club's (radioClubOf) stands and zones with mesh ids, the admin's
 * grace time, and that club's saved channels (an admin's key from the club API, else the Club QR
 * link). Saved channels of a club hidden from the account are returned only as channels never
 * to use.
 * `renumbered`: the places the sync just gave another mesh id (edits.ts), for the radio to
 * announce a check-in there again.
 */
export async function loadClubRadio(
  db: SqlDatabase,
  secrets: Pick<SecureStorage, 'get'>,
  visible: readonly LocalClub[],
  renumbered: readonly Renumbered[] = [],
): Promise<ClubRadio> {
  const saved = await savedClubChannels(secrets);
  const hiddenClubChannels = saved
    .filter((s) => !visible.some((c) => c.id === s.clubId))
    .map((s) => s.channelSet);
  const club = radioClubOf(visible, await loadRadioClubId(db));
  if (!club) return { club: null, hiddenClubChannels };
  const [stands, zones, properties] = await Promise.all([
    loadClubStands(db, club.id),
    loadClubZones(db, club.id),
    loadClubProperties(db, club.id),
  ]);
  const renumbering = renumberingOf(club.id, renumbered);
  const channelSet = saved.find((s) => s.clubId === club.id)?.channelSet;
  return {
    club: {
      clubId: club.id,
      graceMinutes: club.graceMinutes,
      locationPolicy: club.locationPolicy,
      showExact: club.showExact,
      properties,
      stands,
      zones,
      ...(renumbering ? { renumbered: renumbering } : {}),
      ...(channelSet ? { channelSet } : {}),
    },
    hiddenClubChannels,
  };
}
