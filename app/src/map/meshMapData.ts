import {
  FRESHNESS_THRESHOLDS_MS,
  SECOND_MS,
  memberOuting,
  outingPosition,
  positionAge,
  positionShown,
  type CheckInBoard,
  type HelpInbox,
  type MemberCheckIn,
} from '@huntclub/core';
import {
  type ClientState,
  type LatLon,
  type MeshClient,
  type NodeRecord,
  type SignalInput,
  type Unsubscribe,
} from '@huntclub/mesh';
import { INITIALS_MAX } from '@huntclub/shared';

import { openClubStands } from '../checkin/occupancy';
import { openStandOnMap, type ClubStand, type ClubZone } from '../checkin/placement';
import type { MapDataStore } from './dataSource';
import { pace, type PaceOptions } from './pace';
import { placeOf, zoneOnlyWords, type PlaceNames } from './place';
import type { HunterOnMap, MapData, MeshStatus, ZoneOnlyHunter } from './types';

/**
 * Turns what the radio knows (node DB, positions, everyone's open check-ins)
 * and the club's stands saved on this phone into what the map draws. Pure and radio-agnostic: the RadioProvider passes
 * its MeshClient and CheckInBoard to `connectMapData`.
 *
 * Privacy: only hunters with an open check-in are shown (location is shared
 * only while checked in), and never at a position heard before their last
 * check-out (an earlier outing's). Our own node is never in the hunter list.
 * A hunter sharing zone only is never a dot (positionShown): they are listed by
 * zone (zoneOnly), unless their Ask for a Hand is open.
 */

/** The fields of a node record the map reads (MeshClient's NodeRecord fits). */
export type MapNode = Pick<
  NodeRecord,
  'num' | 'lastHeard' | 'positionAt' | 'snr' | 'rssi' | 'hopsAway'
> & {
  user?: { longName?: string; shortName?: string };
  position?: { latitudeI?: number; longitudeI?: number; time?: number };
};

/** Names this phone knows for members, stands and zones (local DB). All optional. */
export type MapNames = PlaceNames & {
  member?: (node: number) => { displayName: string; initials: string } | undefined;
};

export type MeshSnapshot = {
  myNodeNum: number;
  radioConnected: boolean;
  /**
   * The radio's node DB keyed by node number. A collection, never a one-shot
   * iterator: the map reads it more than once (hunters, then mesh status).
   */
  nodes: ReadonlyMap<number, MapNode>;
  checkIns: readonly MemberCheckIn[];
  /**
   * The club's stands from the last club sync saved on this phone (works offline). Absent for a
   * free party, which has no account and no club stands.
   */
  stands?: readonly ClubStand[] | undefined;
  /** The club's zones: under Zone only, a stand in an occupied zone is taken (withOccupancy). */
  zones?: readonly ClubZone[] | undefined;
  /** When this phone last heard a member check out (CheckInBoard.checkedOutAt). */
  checkedOutAt?: (node: number) => number | undefined;
  /** Whether this member's Ask for a Hand is open here (their exact position is drawn). */
  helpOpen?: (node: number) => boolean;
};

/** Short Meshtastic-style id for a node with no name, e.g. "!a1b2". */
const nodeTag = (num: number) => `!${(num >>> 0).toString(16).slice(-4)}`;

/** The name to show for a node: its long name, else its short name, else a short id. */
export function nodeDisplayName(node: Pick<MapNode, 'user'> | undefined, num: number): string {
  return node?.user?.longName?.trim() || node?.user?.shortName?.trim() || nodeTag(num);
}

/** A node's GPS position and when it was heard: one definition, in core (position.ts). */
export { nodePosition } from '@huntclub/core';

/** The signal fields of a node record, copied: the map's data is a snapshot, the record is live. */
function signalInputOf(node: MapNode): SignalInput {
  const { lastHeard, snr, rssi, hopsAway } = node;
  return {
    ...(lastHeard !== undefined ? { lastHeard } : {}),
    ...(snr !== undefined ? { snr } : {}),
    ...(rssi !== undefined ? { rssi } : {}),
    ...(hopsAway !== undefined ? { hopsAway } : {}),
  };
}

export function memberIdentity(node: MapNode | undefined, num: number, names: MapNames) {
  const known = names.member?.(num);
  if (known) return known;
  const shortName = node?.user?.shortName?.trim();
  const displayName = nodeDisplayName(node, num);
  return { displayName, initials: (shortName || displayName).slice(0, INITIALS_MAX) };
}

/** Shown by zone, never as a point: sharing zone only, with no Ask for a Hand open. */
export const sharesZoneOnly = (checkIn: Pick<MemberCheckIn, 'share'>, helpOpen: boolean) =>
  checkIn.share === 'zone' && !helpOpen;

/**
 * Where others may see a hunter as a point (the map's dot, the pin on an alert about them): their
 * radio's GPS position, or for a spot, the pin sent with the check-in. A position heard before
 * this check-in or their last check-out is from an earlier outing (core outingPosition, the rule
 * overdue alerts use too): never shown as where they are now; nor one heard while they shared zone
 * only (positionShown). Not checked in (`checkIn` absent): nothing, unless their Ask for a Hand is
 * open.
 */
export function shownPosition(
  checkIn: MemberCheckIn | undefined,
  node: MapNode | undefined,
  checkedOutAt: number | undefined,
  helpOpen: boolean,
): (LatLon & { heardAt: number }) | undefined {
  if (!checkIn && !helpOpen) return undefined;
  if (checkIn && sharesZoneOnly(checkIn, helpOpen)) return undefined;
  const heard = outingPosition(node, memberOuting(checkIn, checkedOutAt));
  const gps = heard && positionShown(checkIn ?? {}, heard.heardAt, helpOpen) ? heard : undefined;
  return gps ?? (checkIn?.pin ? { ...checkIn.pin, heardAt: checkIn.since } : undefined);
}

function hunterFrom(
  checkIn: MemberCheckIn,
  node: MapNode | undefined,
  names: MapNames,
  checkedOutAt: number | undefined,
  helpOpen: boolean,
): HunterOnMap | undefined {
  const at = shownPosition(checkIn, node, checkedOutAt, helpOpen);
  if (!at) return undefined;
  return {
    id: String(checkIn.node),
    ...memberIdentity(node, checkIn.node, names),
    position: { lat: at.lat, lon: at.lon },
    heardAt: at.heardAt,
    place: placeOf(checkIn, names),
    ...(node ? { signal: signalInputOf(node) } : {}),
  };
}

/** A hunter sharing zone only: their zone in words, and when it was last heard. */
function zoneOnlyFrom(
  checkIn: MemberCheckIn,
  node: MapNode | undefined,
  names: MapNames,
): ZoneOnlyHunter {
  return {
    id: String(checkIn.node),
    ...memberIdentity(node, checkIn.node, names),
    ...(checkIn.zoneId !== undefined ? { zoneId: checkIn.zoneId } : {}),
    ...(checkIn.propertyId !== undefined ? { propertyId: checkIn.propertyId } : {}),
    where: zoneOnlyWords(checkIn, names),
    heardAt: checkIn.zoneHeardAt ?? checkIn.heardAt ?? checkIn.since,
    ...(node ? { signal: signalInputOf(node) } : {}),
  };
}

/** Radios heard (other than ours) within the stale window, and when any was last heard. */
export function meshStatusOf(snapshot: MeshSnapshot, now: number): MeshStatus {
  let radioCount = 0;
  let lastHeardAt: number | null = null;
  for (const node of snapshot.nodes.values()) {
    if (node.num === snapshot.myNodeNum || !node.lastHeard) continue;
    const heardAt = node.lastHeard * SECOND_MS;
    if (positionAge(heardAt, now) < FRESHNESS_THRESHOLDS_MS.stale) radioCount++;
    lastHeardAt = Math.max(lastHeardAt ?? 0, heardAt);
  }
  return { radioConnected: snapshot.radioConnected, radioCount, lastHeardAt };
}

export function buildMapData(snapshot: MeshSnapshot, names: MapNames, now: number): MapData {
  const others = snapshot.checkIns.filter((checkIn) => checkIn.node !== snapshot.myNodeNum);
  const helpOpen = (node: number) => snapshot.helpOpen?.(node) ?? false;
  // Zone only, with no Ask for a Hand open: a zone, never a dot.
  const byZone = (checkIn: MemberCheckIn) => sharesZoneOnly(checkIn, helpOpen(checkIn.node));
  const hunters = others
    .filter((checkIn) => !byZone(checkIn))
    .map((checkIn) =>
      hunterFrom(
        checkIn,
        snapshot.nodes.get(checkIn.node),
        names,
        snapshot.checkedOutAt?.(checkIn.node),
        helpOpen(checkIn.node),
      ),
    )
    .filter((hunter): hunter is HunterOnMap => hunter !== undefined);
  const zoneOnly = others
    .filter(byZone)
    .map((checkIn) => zoneOnlyFrom(checkIn, snapshot.nodes.get(checkIn.node), names));
  const openStands = openClubStands(
    snapshot.stands ?? [],
    snapshot.checkIns,
    snapshot.zones,
    snapshot.myNodeNum,
  ).map(openStandOnMap);
  return {
    hunters,
    ...(zoneOnly.length ? { zoneOnly } : {}),
    openStands,
    mesh: meshStatusOf(snapshot, now),
  };
}

/** The parts of the radio's public API the map listens to. */
export type MapRadio = {
  client: Pick<MeshClient, 'on' | 'myNodeNum' | 'state'> & { nodes: ReadonlyMap<number, MapNode> };
  board: Pick<CheckInBoard, 'on' | 'all' | 'checkedOutAt'>;
  /** The club's stands from club sync; absent for a free party. */
  stands?: readonly ClubStand[] | undefined;
  /** The club's zones from club sync, for stands in an occupied zone; absent for a free party. */
  zones?: readonly ClubZone[] | undefined;
  /** Others' Ask for a Hand: while one is open, its hunter's exact position is drawn. */
  helpInbox?: Pick<HelpInbox, 'on' | 'all'>;
};

/** The hunters whose Ask for a Hand is open (not ended), by node. */
export const openHelpSenders = (inbox: MapRadio['helpInbox']) =>
  new Set((inbox?.all ?? []).filter((h) => h.endedAt === undefined).map((h) => h.sender));

const READY: ClientState = 'ready';

/**
 * Keeps a map data store in step with the radio: recomputes on every position, node info,
 * text (it updates the sender's last heard and signal), app message, check-in change, Ask for a
 * Hand change and link change, paced (`pace`): at most once a second, and not while the app is
 * away, catching up when it is back. The first snapshot is set at once. Returns a stop function.
 * Only the map is paced; safety listens to the radio itself.
 */
export function connectMapData(
  radio: MapRadio,
  store: MapDataStore,
  names: MapNames = {},
  now: () => number = Date.now,
  pacing: PaceOptions = {},
): Unsubscribe {
  const update = () =>
    store.set(
      buildMapData(
        {
          myNodeNum: radio.client.myNodeNum,
          radioConnected: radio.client.state === READY,
          nodes: radio.client.nodes,
          checkIns: radio.board.all,
          stands: radio.stands,
          zones: radio.zones,
          checkedOutAt: (node) => radio.board.checkedOutAt(node),
          helpOpen: (() => {
            const open = openHelpSenders(radio.helpInbox);
            return (node: number) => open.has(node);
          })(),
        },
        names,
        now(),
      ),
    );
  const paced = pace(update, pacing);
  const request = () => paced.request();
  const offs = [
    radio.client.on('position', request),
    radio.client.on('nodeinfo', request),
    radio.client.on('state', request),
    radio.client.on('text', request),
    radio.client.on('appMessage', request),
    radio.board.on('change', request),
    ...(radio.helpInbox ? [radio.helpInbox.on('change', request)] : []),
  ];
  update();
  return () => {
    offs.forEach((off) => off());
    paced.stop();
  };
}
