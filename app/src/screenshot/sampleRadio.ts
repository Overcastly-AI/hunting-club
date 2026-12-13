// What the sample radios hear (the map, the clubhouse board and the zone-only shots), from the
// sample club (sample.ts). Made up; nothing here comes from a radio or the network.
import type { MemberCheckIn } from '@huntclub/core';
import { type LocationPolicy, MINUTE_MS, polygonBounds, SECOND_MS } from '@huntclub/shared';

import { openClubStands } from '../checkin/occupancy';
import { clubPlaceNames, openStandOnMap, placementWhere, zoneWhereAt } from '../checkin/placement';
import { buildMapData, type MapNames, type MapNode } from '../map/meshMapData';
import { HUNTER_PLACE_MODES, zoneOnlyWords } from '../map/place';
import type { HunterOnMap, MapData } from '../map/types';
import {
  DM_HUNTER,
  HUNTERS,
  type Hunter,
  SCREENSHOT_CHECK_IN_PLACEMENT,
  SCREENSHOT_CLUB,
  SCREENSHOT_HERE,
  SCREENSHOT_PLACES,
} from './sample';
/** The map: three hunters (location shared while checked in), the open stand, three radios. */
export function screenshotMapData(now: number): MapData {
  const hunters: HunterOnMap[] = HUNTERS.map((h) => ({
    id: String(h.node),
    displayName: h.displayName,
    initials: h.initials,
    position: h.position,
    heardAt: now - h.heardMinutesAgo * MINUTE_MS,
    place: h.place,
  }));
  return {
    hunters,
    // The same rule as the radio's map data: Creek Stand is taken (Dale's check-in is for it).
    openStands: openClubStands(SCREENSHOT_CLUB.stands, screenshotBoard(now).checkIns).map(
      openStandOnMap,
    ),
    mesh: {
      radioConnected: true,
      radioCount: HUNTERS.length,
      lastHeardAt: now - Math.min(...HUNTERS.map((h) => h.heardMinutesAgo)) * MINUTE_MS,
    },
  };
}

/** The clubhouse board's own radio, at the middle of the property (SCREENSHOT_HERE). */
export const SCREENSHOT_BOARD_NODE = 0x0a11ce00;

const meshIdOf = (places: readonly { meshId: number; name: string }[], name: string) =>
  places.find((p) => p.name === name)!.meshId;

/**
 * A hunter's open check-in as the board's radio heard it, from their place on the map. Sharing
 * zone only, it says the mode, property and zone they are in, never the stand or a pin (as
 * CheckInController sends it).
 */
function checkInOf(
  hunter: Hunter,
  i: number,
  now: number,
  share: LocationPolicy = 'exact',
): MemberCheckIn {
  const { place } = hunter;
  const common = {
    node: hunter.node,
    mode: HUNTER_PLACE_MODES[place.kind],
    checkInId: 0x4000 + i,
    since: now - hunter.outForMinutes * MINUTE_MS,
  };
  if (share === 'zone')
    return {
      ...common,
      ...zoneWhereAt(SCREENSHOT_PLACES, hunter.position),
      share,
      zoneHeardAt: now - hunter.heardMinutesAgo * MINUTE_MS,
    };
  const zoneName =
    place.kind === 'zone' ? place.name : place.kind === 'moving' ? place.zoneName : undefined;
  return {
    ...common,
    ...(place.kind === 'stand' ? { standId: meshIdOf(SCREENSHOT_CLUB.stands, place.name) } : {}),
    ...(zoneName ? { zoneId: meshIdOf(SCREENSHOT_CLUB.zones, zoneName) } : {}),
  };
}

/** A radio's node record, heard `heardAt` (ms) at `position`. */
function nodeRecord(
  num: number,
  user: { longName: string; shortName: string },
  position: { lat: number; lon: number },
  heardAt: number,
): MapNode {
  const seconds = Math.floor(heardAt / SECOND_MS);
  return {
    num,
    lastHeard: seconds,
    user,
    position: {
      latitudeI: Math.round(position.lat * 1e7),
      longitudeI: Math.round(position.lon * 1e7),
      time: seconds,
    },
  };
}

/**
 * What the clubhouse board's own radio knows (the board shot): itself, the three other hunters'
 * radios where the map puts them and their open check-ins, the club's open stands and the names
 * of its stands and zones. The hunters in `zoneOnly` (nodes) share zone only.
 */
export function screenshotBoard(now: number, zoneOnly: readonly number[] = []) {
  const nodes = new Map<number, MapNode>([
    [
      SCREENSHOT_BOARD_NODE,
      nodeRecord(
        SCREENSHOT_BOARD_NODE,
        { longName: 'Clubhouse board', shortName: 'CB' },
        SCREENSHOT_HERE,
        now,
      ),
    ],
    ...HUNTERS.map(
      (h) =>
        [
          h.node,
          nodeRecord(
            h.node,
            { longName: h.displayName, shortName: h.initials },
            h.position,
            now - h.heardMinutesAgo * MINUTE_MS,
          ),
        ] as const,
    ),
  ]);
  const standNames = new Map(SCREENSHOT_CLUB.stands.map((s) => [s.meshId, s.name]));
  const zoneNames = new Map(SCREENSHOT_CLUB.zones.map((a) => [a.meshId, a.name]));
  const names: MapNames = {
    stand: (meshId) => standNames.get(meshId),
    zone: (meshId) => zoneNames.get(meshId),
  };
  return {
    myNodeNum: SCREENSHOT_BOARD_NODE,
    nodes,
    checkIns: HUNTERS.map((h, i) =>
      checkInOf(h, i, now, zoneOnly.includes(h.node) ? 'zone' : 'exact'),
    ),
    stands: SCREENSHOT_CLUB.stands,
    names,
  };
}

/**
 * The zone-only shot: the sample club under Zone only. This phone, checked in at the open stand,
 * shares only its zone ("Your club sees: North 40"); Dale, in Creek Stand, shares only his, so
 * the map shades his zone as occupied and lists him by zone, never as a dot, and his stand shows
 * open (his check-in names no stand). The names are worked out by the app's own rules
 * (placementWhere, zoneOnlyWords), as the map sheet says them.
 */
const ZONE_ONLY_HUNTER = DM_HUNTER;
const placeNames = clubPlaceNames(SCREENSHOT_PLACES);
const myWhere = placementWhere(SCREENSHOT_PLACES, SCREENSHOT_CHECK_IN_PLACEMENT) ?? {};
const hunterWhere = zoneWhereAt(SCREENSHOT_PLACES, ZONE_ONLY_HUNTER.position);
const hunterZone = SCREENSHOT_CLUB.zones.find((z) => z.meshId === hunterWhere.zoneId)!;
export const SCREENSHOT_ZONE_ONLY = {
  /** Where this phone's check-in is, for its own zone-only check-in (OpenCheckIn `where`). */
  where: myWhere,
  /** Our zone, in words: what the club sees of us. */
  mine: zoneOnlyWords(myWhere, placeNames),
  /** The other hunter sharing zone only, and their zone in words. */
  hunter: {
    node: ZONE_ONLY_HUNTER.node,
    name: ZONE_ONLY_HUNTER.displayName,
    zone: zoneOnlyWords(hunterWhere, placeNames),
  },
  /** What the shot frames above its half sheet: his zone, shaded as occupied with its label. */
  frame: polygonBounds(hunterZone.boundary!),
} as const;

/**
 * What the clubhouse board's radio hears under the club's `policy`: under Zone only, Dale shares
 * zone only (the zone-only shot); under Exact, everyone shares exactly.
 */
export const screenshotBoardUnder = (now: number, policy: LocationPolicy) =>
  screenshotBoard(now, policy === 'zone' ? [ZONE_ONLY_HUNTER.node] : []);

/**
 * The map under Zone only (the zone-only shot): the sample map, with Dale out of the dots and
 * listed by his zone instead, and Creek Stand open, as the radio's map data has it (buildMapData
 * of the board's radio hearing him share zone only).
 */
export function screenshotZoneOnlyMapData(now: number): MapData {
  const board = screenshotBoardUnder(now, 'zone');
  const fromRadio = buildMapData(
    {
      myNodeNum: board.myNodeNum,
      radioConnected: true,
      nodes: board.nodes,
      checkIns: board.checkIns,
      stands: board.stands,
      zones: SCREENSHOT_CLUB.zones,
    },
    board.names,
    now,
  );
  const zoneOnly = fromRadio.zoneOnly ?? [];
  const exact = screenshotMapData(now);
  return {
    ...exact,
    hunters: exact.hunters.filter((h) => !zoneOnly.some((z) => z.id === h.id)),
    zoneOnly,
    openStands: fromRadio.openStands,
  };
}
