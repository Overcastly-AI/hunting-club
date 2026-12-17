import {
  APP_THEME_PREFERENCES,
  DEFAULT_TEXT_SIZE_PREFERENCE,
  DEFAULT_THEME_PREFERENCE,
  TEXT_SIZE_PREFERENCES,
  THEME_PREFERENCES,
} from '@huntclub/design';
import { LOCATION_POLICIES, MEMBER_ROLES, TILE_SERVICES } from '@huntclub/shared';

import { sqlList } from './sqlList';
import {
  appState,
  clubMembership,
  freeParty,
  harvestPlaces,
  initialSchema,
  mapPackDownloads,
  myProfile,
  pairedRadio,
} from './schemaBase';
import {
  chatHistory,
  chatReads,
  chatReceivedTextLength,
  chatSendProblem,
  chatShapes,
} from './schemaChat';
import {
  clubDetailsOutbox,
  clubMapPackExtracts,
  clubOutbox,
  clubOutboxOwner,
  clubProperties,
  clubZones,
  harvestUploads,
  outboxKindsRebuild,
  pendingNameSync,
  refusedClubEdits,
} from './schemaClubSync';
import type { Migration } from './types';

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
 * The club switcher (job A19): the club the Club tab shows, by id, chosen there and kept on this
 * phone (never the radio's: that stays `radio_club_id`, changed only by joining a club or Hunt
 * with this club). And who made each club (its `createdBy`, from sync), so the Club tab knows when
 * the account has made as many clubs as one may (CLUBS_PER_USER_MAX) before it asks.
 */
const currentClub = `
ALTER TABLE app_state ADD COLUMN current_club_id TEXT;
ALTER TABLE groups ADD COLUMN created_by TEXT;
`;

/**
 * Saved areas' vectors under one build-less template (offline audit): those saved before were
 * keyed by the weekly build their TileJSON named, which the map no longer reads, so they would
 * draw blank with no signal. Each is marked failed (Retry downloads it again; map/offline.ts).
 */
const vectorsByStableTiles = `
UPDATE map_packs SET status = 'failed' WHERE source = '${TILE_SERVICES.vectors.source}';
`;

/**
 * A harvest keeps the HarvestShare message id its first share went out under (harvest audit,
 * 2026-12-16): a share tried again from My harvests sends the same id, so a phone that already
 * has it shows it once. Null until it is first shared.
 */
const harvestShareMessageId = `
ALTER TABLE harvests ADD COLUMN share_message_id INTEGER;
`;

/**
 * Each club's time zone, from its sync: a harvest shared with the club shows the day and
 * time where the club is, as the web's Harvests page counts it, offline too. Null for a club not
 * synced since, or saved before club time zones: this phone's own zone (clubTimeZone).
 */
const clubTimeZone = `
ALTER TABLE groups ADD COLUMN time_zone TEXT;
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
  { version: 33, name: 'club outbox owner', sql: clubOutboxOwner },
  { version: 34, name: 'saved vectors by stable tiles', sql: vectorsByStableTiles },
  { version: 35, name: 'club map pack extracts', sql: clubMapPackExtracts },
  { version: 36, name: 'chat read marks', sql: chatReads },
  { version: 37, name: 'chat received text length', sql: chatReceivedTextLength },
  { version: 38, name: 'harvest share message id', sql: harvestShareMessageId },
  { version: 39, name: 'club time zone', sql: clubTimeZone },
];
