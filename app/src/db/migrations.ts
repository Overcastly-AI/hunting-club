import { CHECK_IN_MODE_KEYS, MAX_TEXT_CHARS } from '@huntclub/mesh';
import {
  APP_THEME_PREFERENCES,
  DEFAULT_TEXT_SIZE_PREFERENCE,
  DEFAULT_THEME_PREFERENCE,
  TEXT_SIZE_PREFERENCES,
  THEME_PREFERENCES,
} from '@huntclub/design';
import { LOCATION_POLICIES, MEMBER_ROLES, STAND_TYPES } from '@huntclub/shared';

import { CHAT_ITEM_KINDS, SEND_STATES } from '../chat/model';
import { AUDIENCES } from '../domain/audience';
import { CLUB_UPLOADS, SHARE_TARGETS } from '../harvest/harvests';
import { MAP_PACK_STATUSES } from '../map/mapPacks';
import { OUTBOX_KINDS, RETIRED_OUTBOX_KINDS, SAVED_LINE_PREFIX } from '../club/outboxKinds';
import type { Migration } from './types';

/**
 * Local tables from docs/SPEC.md, "Local data model (on the phone)".
 *
 * Conventions:
 * - IDs are UUID strings; Meshtastic node IDs are integers.
 * - Times are integer milliseconds since the Unix epoch.
 * - Records that sync with the cloud carry `updated_at` (last write wins).
 * - Booleans are INTEGER 0/1.
 * - Mesh-sourced rows (check-ins, positions, messages, help requests) have no
 *   foreign keys: they can arrive before the member or group they refer to.
 */
/** A SQL `IN (...)` list from a shared constant, so CHECKs never retype the values. */
const sqlList = (values: readonly string[]) => values.map((v) => `'${v}'`).join(', ');

const initialSchema = `
CREATE TABLE groups (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN (${sqlList(AUDIENCES)})),
  name TEXT NOT NULL,
  channel_key BLOB,
  region TEXT,
  overdue_grace_minutes INTEGER NOT NULL DEFAULT 30,
  entitlement_token TEXT,
  updated_at INTEGER NOT NULL
);

CREATE TABLE members (
  id TEXT PRIMARY KEY NOT NULL,
  group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  initials TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN (${sqlList(MEMBER_ROLES)})),
  node_id INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX members_group_id ON members (group_id);
CREATE INDEX members_node_id ON members (node_id);

CREATE TABLE radios (
  node_id INTEGER PRIMARY KEY NOT NULL,
  member_id TEXT,
  hardware_model TEXT,
  battery_level INTEGER,
  last_heard_at INTEGER,
  last_snr REAL
);

CREATE TABLE areas (
  id TEXT PRIMARY KEY NOT NULL,
  club_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  boundary TEXT,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
CREATE INDEX areas_club_id ON areas (club_id);

CREATE TABLE stands (
  id TEXT PRIMARY KEY NOT NULL,
  club_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  area_id TEXT REFERENCES areas (id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN (${sqlList(STAND_TYPES)})),
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);
CREATE INDEX stands_club_id ON stands (club_id);

CREATE TABLE check_ins (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN (${sqlList(Object.values(CHECK_IN_MODE_KEYS))})),
  stand_id TEXT,
  area_id TEXT,
  pin_lat REAL,
  pin_lon REAL,
  pin_name TEXT,
  checked_in_at INTEGER NOT NULL,
  checked_out_at INTEGER,
  overdue_alert_sent_at INTEGER,
  updated_at INTEGER NOT NULL
);
-- One open check-in per member.
CREATE UNIQUE INDEX check_ins_one_open_per_member
  ON check_ins (member_id) WHERE checked_out_at IS NULL;

-- Last known position only; no location history.
CREATE TABLE positions (
  node_id INTEGER PRIMARY KEY NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  accuracy REAL,
  received_at INTEGER NOT NULL
);

CREATE TABLE messages (
  id TEXT PRIMARY KEY NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('club', 'party', 'direct')),
  sender TEXT NOT NULL,
  body TEXT NOT NULL CHECK (length(body) <= ${MAX_TEXT_CHARS}),
  sent_at INTEGER NOT NULL,
  delivered_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX messages_channel_sent_at ON messages (channel, sent_at);

CREATE TABLE help_requests (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  created_at INTEGER NOT NULL,
  acknowledged_by TEXT,
  resolved_at INTEGER
);

CREATE TABLE harvests (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL,
  species TEXT NOT NULL,
  sex TEXT,
  lat REAL,
  lon REAL,
  stand_id TEXT,
  area_id TEXT,
  notes TEXT,
  photo_uri TEXT,
  shared_with TEXT NOT NULL DEFAULT 'none' CHECK (shared_with IN (${sqlList(SHARE_TARGETS)})),
  harvested_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE map_packs (
  id TEXT PRIMARY KEY NOT NULL,
  bounds TEXT NOT NULL,
  min_zoom INTEGER NOT NULL,
  max_zoom INTEGER NOT NULL,
  source TEXT NOT NULL,
  size_bytes INTEGER,
  downloaded_at INTEGER
);
`;

/**
 * Offline map downloads (Milestone 4). `map_packs.id` is the MapLibre offline
 * pack ID. `bounds` is JSON [west, south, east, north]; zooms are map zooms.
 */
const mapPackDownloads = `
ALTER TABLE map_packs ADD COLUMN name TEXT NOT NULL DEFAULT 'Downloaded area';
ALTER TABLE map_packs ADD COLUMN tile_count INTEGER;
ALTER TABLE map_packs ADD COLUMN status TEXT NOT NULL DEFAULT 'complete'
  CHECK (status IN (${sqlList(MAP_PACK_STATUSES)}));
ALTER TABLE map_packs ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
`;

/**
 * The radio this phone is paired with, so the app reconnects to it on launch.
 * One row at most: one phone talks to one radio at a time.
 */
const pairedRadio = `
CREATE TABLE paired_radio (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  peripheral_id TEXT NOT NULL,
  name TEXT NOT NULL,
  paired_at INTEGER NOT NULL
);
`;

/**
 * Harvest log (Milestone 7). Where a harvest happened is kept as the check-in
 * at the time: mode and the stand/area mesh ids (so it can be shared later)
 * and the place label shown in the list. `shared_at` is when it was last sent.
 */
const harvestPlaces = `
ALTER TABLE harvests ADD COLUMN place_mode TEXT CHECK (place_mode IN (${sqlList(Object.values(CHECK_IN_MODE_KEYS))}));
ALTER TABLE harvests ADD COLUMN place_label TEXT;
ALTER TABLE harvests ADD COLUMN stand_mesh_id INTEGER;
ALTER TABLE harvests ADD COLUMN area_mesh_id INTEGER;
ALTER TABLE harvests ADD COLUMN shared_at INTEGER;
`;

/**
 * One row of app-wide state on this phone. `onboarded_at` is set when the
 * hunter finishes (or skips the rest of) onboarding, so it shows only once.
 */
const appState = `
CREATE TABLE app_state (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  onboarded_at INTEGER
);
INSERT INTO app_state (id) VALUES (1);
`;

/** The hunter's own name and initials (onboarding step "Enter your name"). */
const myProfile = `
ALTER TABLE app_state ADD COLUMN display_name TEXT;
ALTER TABLE app_state ADD COLUMN initials TEXT;
`;

/**
 * The free party this phone is in (core PartyService's StoredParty, as JSON).
 * One row at most. It holds the party's join link, which contains the channel
 * key: never log it.
 */
const freeParty = `
CREATE TABLE party (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  data TEXT NOT NULL
);
`;

/**
 * Club layer (Milestone 9): this phone's membership and cached entitlement on the
 * club's group row, an invite waiting to be redeemed when online, and the server's
 * mesh ids for stands and areas (what check-ins send over the radio).
 */
const clubMembership = `
ALTER TABLE groups ADD COLUMN my_user_id TEXT;
ALTER TABLE groups ADD COLUMN my_role TEXT CHECK (my_role IN (${sqlList(MEMBER_ROLES)}));
ALTER TABLE groups ADD COLUMN subscription_status TEXT;
ALTER TABLE groups ADD COLUMN features_until INTEGER;
ALTER TABLE groups ADD COLUMN pending_invite TEXT;
ALTER TABLE groups ADD COLUMN pending_display_name TEXT;
ALTER TABLE groups ADD COLUMN pending_initials TEXT;
ALTER TABLE groups ADD COLUMN synced_at INTEGER;
ALTER TABLE stands ADD COLUMN mesh_id INTEGER;
ALTER TABLE areas ADD COLUMN mesh_id INTEGER;
CREATE UNIQUE INDEX stands_club_mesh_id ON stands (club_id, mesh_id);
CREATE UNIQUE INDEX areas_club_mesh_id ON areas (club_id, mesh_id);
`;

/**
 * The chat history table (texts, system cards and shared shapes). One row per (kind, sender,
 * message id): the mesh's de-duplication key (packet id for texts, app message id for system
 * cards and shapes). `extra` is JSON for display only (sender name, place, system event, a
 * shape's kind and points). Bodies are stored, never logged. Made by `chatHistory` and remade by
 * `chatShapes` (SQLite cannot change a CHECK in place).
 */
const chatMessagesTable = (name: string, kinds: readonly string[] = CHAT_ITEM_KINDS) => `
CREATE TABLE ${name} (
  kind TEXT NOT NULL CHECK (kind IN (${sqlList(kinds)})),
  sender INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  conversation TEXT NOT NULL,
  body TEXT NOT NULL CHECK (kind <> 'text' OR length(body) <= ${MAX_TEXT_CHARS}),
  at INTEGER NOT NULL,
  mine INTEGER NOT NULL DEFAULT 0,
  send_state TEXT CHECK (send_state IN (${sqlList(SEND_STATES)})),
  delivered_to INTEGER,
  delivered_of INTEGER,
  extra TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (kind, sender, message_id)
);
CREATE INDEX ${name}_conversation_at ON ${name} (conversation, at);
`;

/**
 * Chat history (texts and system cards), kept across app restarts. Replaces
 * the unused `messages` table from version 1. Its kinds as they were then: `chatShapes` added
 * shapes.
 */
const chatHistory = `
DROP INDEX messages_channel_sent_at;
DROP TABLE messages;
${chatMessagesTable(
  'chat_messages',
  CHAT_ITEM_KINDS.filter((k) => k !== 'shape'),
)}`;

/**
 * Pins, lines and areas shared in direct messages, kept with their conversation on this phone
 * only (never the club's stands, areas or property line): chat history takes the `shape` kind.
 * The table is remade with the new CHECK and its rows copied over.
 */
const chatShapes = `
${chatMessagesTable('chat_messages_next')}
INSERT INTO chat_messages_next SELECT * FROM chat_messages;
DROP INDEX chat_messages_conversation_at;
DROP TABLE chat_messages;
ALTER TABLE chat_messages_next RENAME TO chat_messages;
DROP INDEX chat_messages_next_conversation_at;
CREATE INDEX chat_messages_conversation_at ON chat_messages (conversation, at);
`;

/**
 * Why our own text or shape last failed to send (a SendProblem from @huntclub/mesh), so a restart
 * shows the same plain-words reason and Try again. No CHECK: the mesh package may name new
 * problems, and SQLite cannot widen a CHECK in place; the app reads back only names it knows
 * (db/chatHistory.ts). A later remake of `chat_messages` with `chatMessagesTable` must add it.
 */
const chatSendProblem = `
ALTER TABLE chat_messages ADD COLUMN send_problem TEXT;
`;

/**
 * Club map packs downloaded to this phone (PMTiles archives the club's builder
 * made, Milestone 12): the newest ready pack per club and tile source. The
 * archive itself is a file in the app's documents folder (local_uri).
 */
const clubMapPacks = `
CREATE TABLE club_map_packs (
  club_id TEXT NOT NULL,
  source TEXT NOT NULL,
  pack_id TEXT NOT NULL,
  bounds TEXT NOT NULL,
  min_zoom INTEGER NOT NULL,
  max_zoom INTEGER NOT NULL,
  size_bytes INTEGER NOT NULL,
  built_at TEXT NOT NULL,
  local_uri TEXT NOT NULL,
  downloaded_at INTEGER NOT NULL,
  PRIMARY KEY (club_id, source)
);
`;

/**
 * The hunter's theme choice (Settings → Theme): follow the phone, or always dark or light (the
 * choices then; version 22 adds red light).
 */
const themePreference = `
ALTER TABLE app_state ADD COLUMN theme_preference TEXT NOT NULL DEFAULT '${DEFAULT_THEME_PREFERENCE}'
  CHECK (theme_preference IN (${sqlList(THEME_PREFERENCES)}));
`;

/**
 * When the hunter chose "Skip for now" on the name prompt at their first check-in, so it
 * is not asked again (they can still set a name on the Party tab).
 */
const nameSkipped = `
ALTER TABLE app_state ADD COLUMN name_skipped_at INTEGER;
`;

/**
 * The hunter's latest name waiting to reach their clubs (club/nameSync.ts): one row at most,
 * replaced by each edit, removed once every club has it.
 */
const pendingNameSync = `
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

const clubOutbox = `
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
 * waiting edit as it was.
 */
const outboxRebuild = (kinds?: readonly string[]) => `
${outboxTable('pending_club_sync_next', kinds)}
INSERT INTO pending_club_sync_next (key, kind, club_id, payload, revision, queued_at)
  SELECT key, kind, club_id, payload, revision, queued_at FROM pending_club_sync;
DROP TABLE pending_club_sync;
ALTER TABLE pending_club_sync_next RENAME TO pending_club_sync;
`;
const outboxKindsRebuild = outboxRebuild();
/** After the zones migration: the app's current kinds only (no retired `area`). */
const clubDetailsOutbox = outboxRebuild(OUTBOX_KINDS);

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
const refusedClubEdits = `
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
 * Safety state in the field (core's SafetySnapshot, as JSON): our open check-in, an Ask for a Hand
 * still waiting to be seen, the "Still out?" prompt and overdue alerts already sent, and the
 * check-ins the board heard. Kept so a relaunch or a new radio link carries them on
 * (db/safetyStore.ts). One row at most. Mesh-level state (node numbers, mesh ids, message ids),
 * not the synced `check_ins` and `help_requests` records. No channel keys; never logged.
 */
const safetyState = `
CREATE TABLE safety_state (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  data TEXT NOT NULL
);
`;

/**
 * The hunter's map layer choices (shared LayerChoices, as JSON): the basemap, each overlay's
 * switch and opacity, and Recent (db/mapLayers.ts). One row at most, kept so the Map tab opens
 * as it was left, offline too.
 */
const mapLayerChoices = `
CREATE TABLE map_layer_choices (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  data TEXT NOT NULL
);
`;

/**
 * The club roster on the phone (club/members.ts), so the Club tab lists members offline. Replaces
 * the unused `members` table from version 1: one row per (club, member account), since a hunter
 * can be in more than one club. Names and roles only, as the club API lists them to members.
 */
const clubRoster = `
DROP TABLE members;
CREATE TABLE members (
  group_id TEXT NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  initials TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN (${sqlList(MEMBER_ROLES)})),
  node_id INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX members_node_id ON members (node_id);
`;

/**
 * Settings → Theme gains red light and Settings → Text size arrives (docs/SPEC.md "Accessibility").
 * SQLite cannot widen a CHECK, so `app_state` is rebuilt with the app's current theme choices and
 * the text size column, keeping every value as it was.
 */
const displaySettings = `
CREATE TABLE app_state_next (
  id INTEGER PRIMARY KEY NOT NULL CHECK (id = 1),
  onboarded_at INTEGER,
  display_name TEXT,
  initials TEXT,
  theme_preference TEXT NOT NULL DEFAULT '${DEFAULT_THEME_PREFERENCE}'
    CHECK (theme_preference IN (${sqlList(APP_THEME_PREFERENCES)})),
  name_skipped_at INTEGER,
  text_size TEXT NOT NULL DEFAULT '${DEFAULT_TEXT_SIZE_PREFERENCE}'
    CHECK (text_size IN (${sqlList(TEXT_SIZE_PREFERENCES)}))
);
INSERT INTO app_state_next (id, onboarded_at, display_name, initials, theme_preference, name_skipped_at)
  SELECT id, onboarded_at, display_name, initials, theme_preference, name_skipped_at FROM app_state;
DROP TABLE app_state;
ALTER TABLE app_state_next RENAME TO app_state;
`;

/**
 * The club this phone's radio hunts with, by club id (never by name: two clubs can share one).
 * Null until a club is joined or picked on the Club tab (then the first club listed).
 */
const radioClub = `
ALTER TABLE app_state ADD COLUMN radio_club_id TEXT;
`;

/**
 * Where this phone last had a GPS fix, rounded to about a kilometre (shared `roundLastKnown`), so
 * every map opens near the hunter before a new fix comes in. One place only, never a history, and
 * never sent anywhere.
 */
const lastKnownPlace = `
ALTER TABLE app_state ADD COLUMN last_known_lat REAL;
ALTER TABLE app_state ADD COLUMN last_known_lon REAL;
`;

/**
 * A club's properties (docs/SPEC.md "Properties"): its pieces of ground, each with a name, a line,
 * an acreage (the deeded one the admin typed; null for the line's own) and a mesh id, synced from
 * the club API. They replace the club's one line (`groups.boundary`, no longer written): a line
 * saved before is the club's property until the next sync brings the club's real ones. The outbox
 * takes property edits (outboxKindsRebuild), and a club map pack belongs to a property (one per
 * property and tile source); a pack saved before is the line's.
 */
const clubProperties = `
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
const clubZones = `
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
 * Location privacy (docs/SPEC.md "Location privacy"): each club's location policy as this phone
 * last learned it (sync, the Club QR code, the mesh; null: never learned, Exact location), and
 * the hunter's own Show my exact location for that club (on this phone only, off by default).
 * Check-ins and others' zones are kept in the safety snapshot (JSON), so no column changes there.
 */
const locationPrivacy = `
ALTER TABLE groups ADD COLUMN location_policy TEXT CHECK (location_policy IN (${sqlList(LOCATION_POLICIES)}));
ALTER TABLE groups ADD COLUMN show_exact_location INTEGER NOT NULL DEFAULT 0;
`;

/**
 * Where a harvest was logged (docs/SPEC.md "Location privacy"): its property and zone by mesh id
 * as a zone-only share says it, worked out when it was logged (the stand's or pin's place, or the
 * phone's fix on the move), so sharing it later never sends where the phone is now.
 * `where_logged` 1: kept (both ids null: off every property); 0: logged with no place, or
 * before this migration (a share then works it out at the time).
 */
const harvestWhere = `
ALTER TABLE harvests ADD COLUMN where_logged INTEGER NOT NULL DEFAULT 0 CHECK (where_logged IN (0, 1));
ALTER TABLE harvests ADD COLUMN where_property_mesh_id INTEGER;
ALTER TABLE harvests ADD COLUMN where_zone_mesh_id INTEGER;
`;

/**
 * Club map packs by pack id only (offline audit): the saved file:// path broke the club map on
 * iOS after an app update, which moves the app's container. The archive's place is worked out
 * from the pack id each time (`clubMapPackFile`); every saved row keeps its pack id, so nothing
 * is downloaded again.
 */
const clubMapPacksById = `
ALTER TABLE club_map_packs DROP COLUMN local_uri;
`;

/**
 * A member's harvest shared with the club reaches the club API too (harvest/clubUpload.ts): the
 * outbox takes `harvest` uploads, and each harvest keeps where its upload is (`club_upload`: null
 * when none, as for a free hunter or a party share; queued, uploaded, or refused by the club).
 */
const harvestUploads = `
${outboxRebuild(OUTBOX_KINDS)}
ALTER TABLE harvests ADD COLUMN club_upload TEXT CHECK (club_upload IN (${sqlList(CLUB_UPLOADS)}));
`;

/**
 * The club switcher (job A19): the club the Club tab shows, by id, chosen there and kept on this
 * phone (never the radio's: that stays `radio_club_id`, changed only by joining a club or Hunt
 * with this club). And who made each club (its `createdBy`, from sync), so the Club tab knows when
 * the account has made as many clubs as one may (CLUBS_PER_USER_MAX) before it asks.
 */
const currentClub = `
ALTER TABLE app_state ADD COLUMN current_club_id TEXT;
ALTER TABLE groups ADD COLUMN created_by TEXT;
`;

export const migrations: readonly Migration[] = [
  { version: 1, name: 'initial local schema', sql: initialSchema },
  { version: 2, name: 'map pack downloads', sql: mapPackDownloads },
  { version: 3, name: 'paired radio', sql: pairedRadio },
  { version: 4, name: 'harvest places', sql: harvestPlaces },
  { version: 5, name: 'app state', sql: appState },
  { version: 6, name: 'my profile', sql: myProfile },
  { version: 7, name: 'free party', sql: freeParty },
  { version: 8, name: 'club membership and mesh ids', sql: clubMembership },
  { version: 9, name: 'chat history', sql: chatHistory },
  { version: 10, name: 'club map packs', sql: clubMapPacks },
  { version: 11, name: 'theme preference', sql: themePreference },
  { version: 12, name: 'name prompt skipped', sql: nameSkipped },
  { version: 13, name: 'pending name sync', sql: pendingNameSync },
  { version: 14, name: 'club map edits outbox', sql: clubOutbox },
  { version: 15, name: 'club area edits', sql: outboxKindsRebuild },
  { version: 16, name: 'refused club edits', sql: refusedClubEdits },
  { version: 17, name: 'safety state', sql: safetyState },
  { version: 18, name: 'map layer choices', sql: mapLayerChoices },
  { version: 19, name: 'chat shared shapes', sql: chatShapes },
  { version: 20, name: 'club roster', sql: clubRoster },
  { version: 21, name: 'chat send problem', sql: chatSendProblem },
  { version: 22, name: 'red light and text size', sql: displaySettings },
  { version: 23, name: 'radio club', sql: radioClub },
  { version: 24, name: 'last known place', sql: lastKnownPlace },
  { version: 25, name: 'club properties', sql: clubProperties },
  { version: 26, name: 'club zones', sql: clubZones },
  { version: 27, name: 'location privacy', sql: locationPrivacy },
  { version: 28, name: 'harvest zone when logged', sql: harvestWhere },
  { version: 29, name: 'club map packs by pack id', sql: clubMapPacksById },
  { version: 30, name: 'club details edits', sql: clubDetailsOutbox },
  { version: 31, name: 'harvest uploads', sql: harvestUploads },
  { version: 32, name: 'current club', sql: currentClub },
];
