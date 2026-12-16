import { CLUB_UPLOADS } from '../harvest/harvests';
import { OUTBOX_KINDS, RETIRED_OUTBOX_KINDS, SAVED_LINE_PREFIX } from '../club/outboxKinds';
import { sqlList } from './sqlList';

// The club outbox, refused edits, properties and zones (migrations.ts lists every version).

/**
 * The hunter's latest name waiting to reach their clubs (club/nameSync.ts): one row at most,
 * replaced by each edit, removed once every club has it.
 */
export const pendingNameSync = `
CREATE TABLE pending_name_sync (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  display_name TEXT NOT NULL,
  initials TEXT NOT NULL,
  queued_at INTEGER NOT NULL
);
`;

/**
 * Club map editing in the app (club/edits.ts): the club's property line on the phone, and one
 * outbox (club/outbox.ts) for every club change made offline. The name queue of version 13
 * moves into it, so a rename and a map edit wait and go out the same way.
 */
/** The club outbox's table, its kinds checked against the app's list (club/outboxKinds.ts). */
/**
 * The outbox table. Migrations before the zones one also allow the kinds retired since (an `area`
 * edit waiting then is renamed by it), so a phone that skipped versions migrates in one go.
 */
const outboxTable = (
  name: string,
  kinds: readonly string[] = [...OUTBOX_KINDS, ...RETIRED_OUTBOX_KINDS],
) => `
CREATE TABLE ${name} (
  key TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN (${sqlList(kinds)})),
  club_id TEXT,
  payload TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  queued_at INTEGER NOT NULL
);`;

export const clubOutbox = `
ALTER TABLE groups ADD COLUMN boundary TEXT;
${outboxTable('pending_club_sync')}
INSERT INTO pending_club_sync (key, kind, club_id, payload, queued_at)
  SELECT 'name', 'name', NULL,
         json_object('displayName', display_name, 'initials', initials), queued_at
  FROM pending_name_sync;
DROP TABLE pending_name_sync;
`;

/**
 * The outbox takes a new kind of edit (club areas in version 15, properties in 25, the club's own
 * details in 30: club/edits.ts).
 * SQLite cannot change a CHECK, so the table is rebuilt with the app's current kinds, keeping every
 * waiting edit as it was. Only before version 33: a rebuild after it must keep `owner_user_id` too.
 */
const outboxRebuild = (kinds?: readonly string[]) => `
${outboxTable('pending_club_sync_next', kinds)}
INSERT INTO pending_club_sync_next (key, kind, club_id, payload, revision, queued_at)
  SELECT key, kind, club_id, payload, revision, queued_at FROM pending_club_sync;
DROP TABLE pending_club_sync;
ALTER TABLE pending_club_sync_next RENAME TO pending_club_sync;
`;
export const outboxKindsRebuild = outboxRebuild();
/** After the zones migration: the app's current kinds only (no retired `area`). */
export const clubDetailsOutbox = outboxRebuild(OUTBOX_KINDS);

/** An `area` outbox kind or key (`area:<club>:<id>`) as the zone's (`zone:<club>:<id>`). */
const zoneKind = `CASE kind WHEN 'area' THEN 'zone' ELSE kind END`;
const zoneKey = `CASE kind WHEN 'area' THEN 'zone:' || substr(key, 6) ELSE key END`;
/** A waiting area edit's payload as a zone edit's: its `areaId` is its `zoneId`. */
const zonePayload = `CASE kind WHEN 'area'
  THEN json_remove(json_set(payload, '$.zoneId', json_extract(payload, '$.areaId')), '$.areaId')
  ELSE payload END`;

/**
 * Queued club edits the club API refused (club/refusals.ts): each was discarded from the outbox,
 * and this note says what did not save and why until the hunter dismisses it. One per outbox key.
 * `code` is the club API's error code (@huntclub/shared CLUB_API_ERRORS); `message` its words,
 * shown only for `invalid`. Never a channel key or message body.
 */
export const refusedClubEdits = `
CREATE TABLE refused_club_edits (
  key TEXT PRIMARY KEY NOT NULL,
  club_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0 CHECK (deleted IN (0, 1)),
  name TEXT,
  code TEXT NOT NULL,
  message TEXT NOT NULL,
  refused_at INTEGER NOT NULL
);
`;

/**
 * A club's properties (docs/SPEC.md "Properties"): its pieces of ground, each with a name, a line,
 * an acreage (the deeded one the admin typed; null for the line's own) and a mesh id, synced from
 * the club API. They replace the club's one line (`groups.boundary`, no longer written): a line
 * saved before is the club's property until the next sync brings the club's real ones. The outbox
 * takes property edits (outboxKindsRebuild), and a club map pack belongs to a property (one per
 * property and tile source); a pack saved before is the line's.
 */
export const clubProperties = `
CREATE TABLE properties (
  id TEXT PRIMARY KEY NOT NULL,
  club_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  mesh_id INTEGER,
  name TEXT NOT NULL,
  boundary TEXT NOT NULL,
  acreage REAL,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
CREATE INDEX properties_club_id ON properties (club_id);
CREATE UNIQUE INDEX properties_club_mesh_id ON properties (club_id, mesh_id);
INSERT INTO properties (id, club_id, name, boundary, updated_at)
  SELECT '${SAVED_LINE_PREFIX}' || id, id, name, boundary, updated_at FROM groups
  WHERE kind = 'club' AND boundary IS NOT NULL;
${outboxKindsRebuild}
CREATE TABLE club_map_packs_next (
  club_id TEXT NOT NULL,
  property_id TEXT NOT NULL,
  source TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  bounds TEXT NOT NULL,
  min_zoom INTEGER NOT NULL,
  max_zoom INTEGER NOT NULL,
  size_bytes INTEGER NOT NULL,
  built_at TEXT NOT NULL,
  local_uri TEXT NOT NULL,
  downloaded_at INTEGER NOT NULL,
  PRIMARY KEY (club_id, property_id, source)
);
INSERT INTO club_map_packs_next (club_id, property_id, source, pack_id, bounds, min_zoom,
    max_zoom, size_bytes, built_at, local_uri, downloaded_at)
  SELECT club_id, '${SAVED_LINE_PREFIX}' || club_id, source, pack_id, bounds, min_zoom, max_zoom,
         size_bytes, built_at, local_uri, downloaded_at FROM club_map_packs;
DROP TABLE club_map_packs;
ALTER TABLE club_map_packs_next RENAME TO club_map_packs;
`;

/**
 * Zones (docs/SPEC.md "Properties, zones and location privacy"): the club's areas become zones,
 * each of one property (`property_id`, from the next sync; null until then, and for an area not on
 * a property yet). Same rows and mesh ids. Every `area_id` column is renamed `zone_id` (a stand's
 * is no longer written: its zone is where it stands, placeAt), the harvests' `area_mesh_id`
 * `zone_mesh_id`. Waiting and refused zone edits get the zone's kind and key (a waiting one's
 * `areaId` becomes its `zoneId`), and the outbox's
 * kinds lose `area`. Check-in modes keep their stored keys (In a zone is stored as `area`).
 */
export const clubZones = `
ALTER TABLE areas RENAME TO zones;
ALTER TABLE zones ADD COLUMN property_id TEXT;
DROP INDEX areas_club_id;
CREATE INDEX zones_club_id ON zones (club_id);
DROP INDEX areas_club_mesh_id;
CREATE UNIQUE INDEX zones_club_mesh_id ON zones (club_id, mesh_id);
ALTER TABLE stands RENAME COLUMN area_id TO zone_id;
ALTER TABLE check_ins RENAME COLUMN area_id TO zone_id;
ALTER TABLE harvests RENAME COLUMN area_id TO zone_id;
ALTER TABLE harvests RENAME COLUMN area_mesh_id TO zone_mesh_id;
${outboxTable('pending_club_sync_next', OUTBOX_KINDS)}
INSERT INTO pending_club_sync_next (key, kind, club_id, payload, revision, queued_at)
  SELECT ${zoneKey}, ${zoneKind}, club_id, ${zonePayload}, revision, queued_at
  FROM pending_club_sync;
DROP TABLE pending_club_sync;
ALTER TABLE pending_club_sync_next RENAME TO pending_club_sync;
UPDATE refused_club_edits SET key = ${zoneKey}, kind = ${zoneKind} WHERE kind = 'area';
`;

/**
 * A member's harvest shared with the club reaches the club API too (harvest/clubUpload.ts): the
 * outbox takes `harvest` uploads, and each harvest keeps where its upload is (`club_upload`: null
 * when none, as for a free hunter or a party share; queued, uploaded, or refused by the club).
 */
export const harvestUploads = `
${outboxRebuild(OUTBOX_KINDS)}
ALTER TABLE harvests ADD COLUMN club_upload TEXT CHECK (club_upload IN (${sqlList(CLUB_UPLOADS)}));
`;

/**
 * Each waiting club change belongs to the account that made it (club/outbox.ts), and only that
 * account's are sent (the sync audit, 2026-12-14): one queued before a sign-out is never sent with
 * the next account's token. Changes already waiting get the account their club was synced as on
 * this phone (whose role allowed them), and the name the phone's one club account, if it has just
 * one. One with no account known is kept but never sent (a newer edit of it takes the account that
 * makes it).
 */
export const clubOutboxOwner = `
ALTER TABLE pending_club_sync ADD COLUMN owner_user_id TEXT;
UPDATE pending_club_sync
  SET owner_user_id = (SELECT my_user_id FROM groups WHERE groups.id = pending_club_sync.club_id)
  WHERE club_id IS NOT NULL;
UPDATE pending_club_sync
  SET owner_user_id = (SELECT MIN(my_user_id) FROM groups WHERE my_user_id IS NOT NULL)
  WHERE club_id IS NULL
    AND (SELECT COUNT(DISTINCT my_user_id) FROM groups WHERE my_user_id IS NOT NULL) = 1;
`;

/**
 * Club map packs bring their extracts of our contours and public land offline (the map-pack audit,
 * 2026-12-16): each saved pack lists the extracts saved with it (a JSON array of their ids, the
 * map draws those overlays from them within the pack). Packs saved before list none, and are
 * downloaded again with their extracts by the next sync (their extract files are missing).
 */
export const clubMapPackExtracts = `
ALTER TABLE club_map_packs ADD COLUMN extracts TEXT NOT NULL DEFAULT '[]';
`;
