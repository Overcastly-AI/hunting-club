// The screenshot mode's sample club, built from the one sample property (@huntclub/shared/sample,
// the web's sign-in backdrop): its stands and zones, three other hunters' radios at fixed places,
// and a short club chat. Made up; nothing here comes from a radio or the network.
import type { Placement } from '@huntclub/core';
import { CheckInMode, SharedShapeKind } from '@huntclub/mesh';
import { DAY_MS, type Member, MINUTE_MS, polygonBounds } from '@huntclub/shared';
import {
  SAMPLE_CLUB_ID,
  SAMPLE_PROPERTY,
  SAMPLE_RECORD_TIME,
  sampleClubRecords,
} from '@huntclub/shared/sample';

import {
  chatItemId,
  directConversation,
  groupConversation,
  type ChatItem,
  type ShapeItem,
} from '../chat/model';
import type { ClubPlaces, ClubZone, ClubStand } from '../checkin/placement';
import type { ClubEntitlement } from '../club/entitlement';
import type { ClubSnapshot } from '../club/clubSnapshot';
import type { ClubGround } from '../club/store';
import type { MyProfile } from '../db/appState';
import type { HunterPlace } from '../map/types';

/**
 * The fixed clock: Saturday November 14, 2026, 3:40 PM in central Illinois (21:40 UTC), about an
 * hour before sunset there, so sunrise, sunset and "heard 2 min ago" read the same every run.
 */
export const SCREENSHOT_NOW = Date.UTC(2026, 10, 14, 21, 40);

/** This phone's hunter. */
export const SCREENSHOT_ME: MyProfile = { displayName: 'Jake S.', initials: 'JS' };
const MY_NODE = 0x0a11ce01;

const [west, south, east, north] = polygonBounds(SAMPLE_PROPERTY.boundary);
/**
 * Where the emulator's GPS puts this phone: the middle of the property. (The Map tab opens on the
 * property itself, fitted to the open map, as it does for every member.)
 */
export const SCREENSHOT_HERE = { lat: (south + north) / 2, lon: (west + east) / 2 };

const { north: northZone, creek: creekZone } = SAMPLE_PROPERTY.zones;

/** The club's open (active) stands, as check-in offers them; closed stands are hidden. */
const activeStands = SAMPLE_PROPERTY.stands.filter((s) => s.active);
const standOf = (name: string) => activeStands.find((s) => s.name === name)!;
const creekStand = standOf('Creek Stand');
const bigOak = standOf('Big Oak Ladder');

export type Hunter = {
  node: number;
  displayName: string;
  initials: string;
  position: { lat: number; lon: number };
  place: HunterPlace;
  heardMinutesAgo: number;
  /** How long ago they checked in (the clubhouse board's "Since"). */
  outForMinutes: number;
};

/** The three other hunters out today, each heard by this phone's radio. */
export const HUNTERS: readonly Hunter[] = [
  {
    node: 0x0a11ce02,
    displayName: 'Dale B.',
    initials: 'DB',
    position: { lat: creekStand.lat, lon: creekStand.lon },
    place: { kind: 'stand', name: creekStand.name },
    heardMinutesAgo: 2,
    outForMinutes: 560,
  },
  {
    node: 0x0a11ce03,
    displayName: 'Ruth K.',
    initials: 'RK',
    position: { lat: 40.0126, lon: -89.9938 },
    place: { kind: 'moving', zoneName: northZone.name },
    heardMinutesAgo: 1,
    outForMinutes: 110,
  },
  {
    node: 0x0a11ce04,
    displayName: 'Sam L.',
    initials: 'SL',
    position: { lat: 40.0027, lon: -89.9915 },
    place: { kind: 'zone', name: creekZone.name },
    heardMinutesAgo: 6,
    outForMinutes: 85,
  },
];

/** The sample club's features are open for a year from the fixed day. */
const FEATURES_UNTIL = SCREENSHOT_NOW + 365 * DAY_MS;

/**
 * The sample club's entitlement token, signed once for screenshot mode (features until
 * FEATURES_UNTIL) by a key thrown away after signing it, so nothing else can ever be signed with
 * it. Screenshot mode's club services trust that key (SCREENSHOT_ENTITLEMENT_KEY); the app never
 * does.
 */
const SCREENSHOT_ENTITLEMENT_TOKEN =
  'eyJ2IjoxLCJrZXkiOiJZMkNpTFVTQ2VGSFFIaHFHUFliSGczYzFoVlM0YTgzcm1vVUFUaXd6ZXNNIiwiY2x1YklkIjoiMGI5YzRiNmUtNmE0My00YzU1LTlhMWUtMmY2YThmMGMxYTAxIiwiZmVhdHVyZXNVbnRpbCI6IjIwMjctMTEtMTRUMjE6NDA6MDAuMDAwWiIsImlzc3VlZEF0IjoiMjAyNi0xMS0xNFQyMTo0MDowMC4wMDBaIn0.S4VdAB_mhkHo_my3MxsPlKFn6fmXGt4dV0DGpO0W2JUzGAjfTeTM-ZpysVFFiheWEifR6xGMOmybhOoaan0IBw';
export const SCREENSHOT_ENTITLEMENT_KEY = 'Y2CiLUSCeFHQHhqGPYbHg3c1hVS4a83rmoUATiwzesM';

export const SCREENSHOT_ENTITLEMENT: ClubEntitlement = {
  clubId: SAMPLE_CLUB_ID,
  clubName: SAMPLE_PROPERTY.name,
  featuresUntil: FEATURES_UNTIL,
};

/** The sample club's overdue grace time (the club record's), for Check In and the board. */
export const SCREENSHOT_GRACE_MINUTES = sampleClubRecords().club.overdueGraceMinutes;

/** This phone's hunter's account (made up). */
export const SCREENSHOT_USER_ID = '3c8e1f2a-4b5d-4e6f-8a9b-0c1d2e3f4a0a';

/**
 * The sample club as a sync saves it on the phone (the shared sample records), with this phone's
 * hunter as its admin and its features open: so the Club tab offers Edit club map and the club
 * map editor opens on its property, its zones and stands.
 */
export function screenshotClubSnapshot(): ClubSnapshot {
  const { club, properties, zones, stands } = sampleClubRecords();
  const membership: Member = {
    clubId: SAMPLE_CLUB_ID,
    userId: SCREENSHOT_USER_ID,
    ...SCREENSHOT_ME,
    role: 'admin',
    createdAt: SAMPLE_RECORD_TIME,
    updatedAt: SAMPLE_RECORD_TIME,
  };
  return {
    club,
    properties,
    zones,
    stands,
    membership,
    // The roster: this phone's hunter (the admin) and the three other hunters out today.
    members: [
      membership,
      ...HUNTERS.map(({ displayName, initials, node }, i) => ({
        ...membership,
        userId: SCREENSHOT_USER_ID.replace(/0a$/, `0${i + 1}`),
        displayName,
        initials,
        nodeId: node,
        role: 'member' as const,
      })),
    ],
    entitlement: {
      clubId: SAMPLE_CLUB_ID,
      status: 'active',
      featuresUntil: new Date(FEATURES_UNTIL).toISOString(),
      token: SCREENSHOT_ENTITLEMENT_TOKEN,
    },
  };
}

/**
 * Stands and zones for Check In, as a club sync saves them. Who is in a stand comes from the
 * check-ins heard, as in the app (withOccupancy, openClubStands): under Exact, Dale's names Creek
 * Stand, so it is taken; under Zone only his names no stand but his zone, so every stand in that
 * zone is taken, with no name (screenshotBoardUnder; owner rule 2026-12-08).
 */
export const SCREENSHOT_CLUB: { stands: readonly ClubStand[]; zones: readonly ClubZone[] } = {
  stands: activeStands.map((s, i) => ({
    meshId: i + 1,
    name: s.name,
    type: s.type,
    position: { lat: s.lat, lon: s.lon },
  })),
  zones: [northZone, creekZone].map((a, i) => ({
    meshId: i + 1,
    name: a.name,
    boundary: a.boundary,
  })),
};

/** The club's property and its zones, as the Map tab draws them for every member. */
export const SCREENSHOT_GROUND: ClubGround = {
  properties: sampleClubRecords().properties.map(({ id, meshId, name, boundary, acreage }) => ({
    id,
    meshId,
    name,
    boundary,
    ...(acreage === undefined ? {} : { acreage }),
    synced: true,
  })),
  // With their mesh ids, as a sync saves them: a zone-only hunter's zone is shaded by its id.
  zones: SCREENSHOT_CLUB.zones.map((a) => ({
    id: `zone-${a.meshId}`,
    meshId: a.meshId,
    name: a.name,
    boundary: a.boundary!,
    synced: true,
  })),
};

/** Where this phone checks in for the checked-in shot: the open stand. */
export const SCREENSHOT_CHECK_IN_STAND = SCREENSHOT_CLUB.stands.find(
  (s) => s.name === bigOak.name,
)!;

/** This phone's check-in for the checked-in shots: at the open stand. */
export const SCREENSHOT_CHECK_IN_PLACEMENT: Placement = {
  mode: CheckInMode.Stand,
  standId: SCREENSHOT_CHECK_IN_STAND.meshId,
  pin: SCREENSHOT_CHECK_IN_STAND.position,
};

/** The club's ground by mesh id (its property, zones and stands): where a place is (placeAt). */
export const SCREENSHOT_PLACES: ClubPlaces = {
  properties: sampleClubRecords().properties.map(({ meshId, name, boundary }) => ({
    meshId,
    name,
    boundary,
  })),
  ...SCREENSHOT_CLUB,
};

export const SCREENSHOT_NODES = {
  me: MY_NODE,
  others: HUNTERS.map((h) => ({
    num: h.node,
    user: { longName: h.displayName, shortName: h.initials },
  })),
};

/**
 * Dale's direct thread with this phone: the way in he drew from his stand to Big Oak Ladder, as a
 * shared line (the chat-shape shots, and the map's "From chat with" overlay).
 */
export const [DM_HUNTER] = HUNTERS as [Hunter];
export const SCREENSHOT_DM = { node: DM_HUNTER.node, name: DM_HUNTER.displayName } as const;

function screenshotShape(now: number): ShapeItem {
  const messageId = 0x5100;
  const mid = { lat: (creekStand.lat + bigOak.lat) / 2, lon: creekStand.lon };
  return {
    kind: 'shape',
    id: chatItemId('shape', DM_HUNTER.node, messageId),
    messageId,
    conversation: directConversation(DM_HUNTER.node),
    from: DM_HUNTER.node,
    fromName: DM_HUNTER.displayName,
    mine: false,
    shape: {
      shape: SharedShapeKind.Line,
      label: 'Walk in along the creek',
      points: [
        { lat: creekStand.lat, lon: creekStand.lon },
        mid,
        { lat: bigOak.lat, lon: bigOak.lon },
      ],
    },
    at: now - 12 * MINUTE_MS,
  };
}

/** The chat item id of Dale's shared line: the map's overlay fits to it. */
export const screenshotShapeId = (now: number) => screenshotShape(now).id;

/** The Whole club thread (three hunters and this phone, oldest first), then Dale's direct thread. */
export function screenshotChat(now: number): ChatItem[] {
  const [dale, ruth, sam] = HUNTERS as [Hunter, Hunter, Hunter];
  const lines: { from: Hunter | null; minutesAgo: number; text: string }[] = [
    { from: dale, minutesAgo: 52, text: 'Two does crossed the creek below me just after sunrise.' },
    { from: ruth, minutesAgo: 31, text: 'Walking the north fence line. Out by sunset.' },
    { from: null, minutesAgo: 18, text: `Sitting ${bigOak.name} till dark if it's free.` },
    { from: sam, minutesAgo: 9, text: 'Wind is out of the northwest. Big Oak should be good.' },
  ];
  const club = lines.map(({ from, minutesAgo, text }, i): ChatItem => {
    const node = from?.node ?? MY_NODE;
    const messageId = 0x5000 + i;
    return {
      kind: 'text',
      id: chatItemId('text', node, messageId),
      messageId,
      conversation: groupConversation('club'),
      from: node,
      fromName: from?.displayName ?? 'You',
      mine: from === null,
      text,
      at: now - minutesAgo * MINUTE_MS,
      ...(from ? { place: from.place } : { sendState: 'sent', packetId: messageId }),
      ...(from ? {} : { delivered: { to: HUNTERS.length, of: HUNTERS.length } }),
    } satisfies ChatItem;
  });
  return [...club, screenshotShape(now)];
}
