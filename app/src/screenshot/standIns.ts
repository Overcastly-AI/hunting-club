// The screenshot mode's stand-in radios (mode.tsx): Check In, chat, Ask for a Hand, harvest sharing
// and the clubhouse board for the sample club (sample.ts, sampleRadio.ts). Nothing is sent.
import { LocationPrivacy, type MemberCheckIn, type OpenCheckIn } from '@huntclub/core';
import {
  checkInShare,
  DEFAULT_LOCATION_POLICY,
  type LocationPolicy,
  MINUTE_MS,
} from '@huntclub/shared';

import type { BoardRadio } from '../board/BoardRadio';
import type { ChatRadio } from '../chat/ChatRadio';
import type { CheckInRadio, StandOccupancy } from '../checkin/CheckInRadio';
import type { HarvestRadio } from '../harvest/HarvestRadio';
import { memberIdentity } from '../map/meshMapData';
import type { SafetyRadio } from '../safety/SafetyRadio';
import {
  SCREENSHOT_CHECK_IN_PLACEMENT,
  SCREENSHOT_CLUB,
  SCREENSHOT_GRACE_MINUTES,
  SCREENSHOT_NODES,
} from './sample';
import { screenshotBoard, screenshotBoardUnder, SCREENSHOT_ZONE_ONLY } from './sampleRadio';

const sent = () => ({
  id: 0,
  result: Promise.resolve({ status: 'sent' as const }),
  written: Promise.resolve(true),
});
const never = () => () => undefined;

/** Our open check-in, none until a shot checks in, and who listens for it. */
function standInCheckIns() {
  const listeners = new Set<() => void>();
  const on = (_event: 'change', listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const checkIns = {
    current: null as OpenCheckIn | null,
    on,
    checkIn: sent,
    checkOut: sent,
    extend: sent,
  };
  const changed = () => {
    for (const listener of listeners) listener();
  };
  return { checkIns, on, changed };
}

/**
 * Who is in which stand: the other hunters' check-ins as heard under the club's policy (Dale's
 * names Creek Stand under Exact, no stand under Zone only), named as the app names them.
 */
function standInHeard() {
  let heard = screenshotBoardUnder(Date.now(), DEFAULT_LOCATION_POLICY);
  const listeners = new Set<(all: MemberCheckIn[]) => void>();
  const board: StandOccupancy['board'] = {
    get all() {
      return heard.checkIns;
    },
    on: (_event, listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  const nameOf = (node: number) =>
    memberIdentity(heard.nodes.get(node), node, heard.names).displayName;
  /** Hears the other hunters again under the club's `policy`. */
  const hearUnder = (now: number, policy: LocationPolicy) => {
    heard = screenshotBoardUnder(now, policy);
    for (const listener of listeners) listener(heard.checkIns);
  };
  return { board, nameOf, hearUnder };
}

/**
 * Check In for the sample club: its open stands; nobody checked in until a shot says so. The
 * club's location policy is Exact unless a shot says Zone only (the zone-only shot), and what our
 * check-in shares follows it by the shared rule (checkInShare), as CheckInController's does.
 */
export function standInCheckIn(): CheckInRadio & {
  setCheckedIn: (on: boolean, policy?: LocationPolicy) => void;
} {
  const { checkIns, on, changed } = standInCheckIns();
  const privacy = new LocationPrivacy();
  const { board, nameOf, hearUnder } = standInHeard();
  return {
    audience: 'club',
    graceMinutes: SCREENSHOT_GRACE_MINUTES,
    club: { ...SCREENSHOT_CLUB, board, nameOf },
    checkIns: checkIns as unknown as CheckInRadio['checkIns'],
    sharing: {
      privacy,
      get share() {
        return checkIns.current ? (checkIns.current.share ?? DEFAULT_LOCATION_POLICY) : null;
      },
      policyWaiting: false,
      get current() {
        return checkIns.current;
      },
      on,
    } as unknown as CheckInRadio['sharing'],
    /**
     * Checked in at the open stand since 40 minutes ago, or not checked in, under the club's
     * `policy` (Exact unless given): under Zone only it shares the stand's zone (its `where`).
     */
    setCheckedIn(checkedIn, policy = DEFAULT_LOCATION_POLICY) {
      const now = Date.now();
      privacy.setPolicy(policy);
      hearUnder(now, policy);
      const share = checkInShare(policy, privacy.showExact);
      checkIns.current = checkedIn ? checkedInAtStand(now, policy, share) : null;
      changed();
    },
  };
}

/** Our check-in at the open stand since 40 minutes ago, sharing `share` under `policy`. */
function checkedInAtStand(now: number, policy: LocationPolicy, share: LocationPolicy): OpenCheckIn {
  return {
    placement: SCREENSHOT_CHECK_IN_PLACEMENT,
    messageId: 0x7000,
    checkedInAt: now - 40 * MINUTE_MS,
    modeSince: now - 40 * MINUTE_MS,
    policy,
    share,
    ...(share === 'zone' ? { where: SCREENSHOT_ZONE_ONLY.where } : {}),
  };
}

/** Whole-club chat with the three other hunters' radios as the people to message. */
export function standInChat(now: number): ChatRadio {
  const lastHeard = Math.floor(now / 1000);
  const nodes = new Map(SCREENSHOT_NODES.others.map((n) => [n.num, { ...n, lastHeard }]));
  let packetId = 0x6000;
  return {
    client: {
      on: never,
      sendText: () => ({ ...sent(), id: packetId++ }),
      sendAppMessage: () => ({ ...sent(), id: packetId++ }),
      // Every radio in the shot has swapped node info with ours: nothing to ask for.
      hasPublicKey: () => true,
      requestNodeInfo: () => undefined,
      myNodeNum: SCREENSHOT_NODES.me,
      nodes,
    },
    delivery: { track: () => undefined, on: never },
    board: { get: () => undefined },
    audience: 'club',
    groupSize: () => SCREENSHOT_NODES.others.length,
    channelOf: (segment) => (segment === 'club' ? 0 : 1),
    segmentOfChannel: (channel) => (channel === 0 ? 'club' : 'party'),
  };
}

/**
 * Ask for a Hand over the stand-in chat radio: the slide is live (nothing is sent on a shot), so
 * the sheet shows what a hunter with a radio sees, not "connect your radio".
 */
export function standInSafety(chat: ChatRadio): SafetyRadio {
  return {
    // The radio in a shot is linked.
    client: { ...chat.client, state: 'ready' },
    help: {
      current: null,
      on: never,
      ask: () => undefined,
      cancel: () => undefined,
    } as unknown as SafetyRadio['help'],
    helpInbox: {
      all: [],
      on: never,
      dismiss: () => undefined,
      markSeen: () => undefined,
      answer: () => null,
    },
    overdue: { on: never, selfPrompt: null } as unknown as SafetyRadio['overdue'],
    // A shot's board: nobody has checked out.
    board: { get: (n) => chat.board.get(n), checkedOutAt: () => undefined },
    audience: chat.audience,
  };
}

/** Sharing a harvest with the sample club (the Log a harvest shot): nothing is sent. */
export function standInHarvest(chat: ChatRadio): HarvestRadio {
  return {
    sharer: {
      share: sent,
      sharing: () => 'exact',
      whereOf: () => undefined,
      whereToKeep: () => undefined,
    } as unknown as HarvestRadio['sharer'],
    audience: chat.audience,
    channelOf: chat.channelOf,
  };
}

/**
 * The clubhouse board's own radio (the board shot): the three other hunters heard and checked in
 * where the map puts them, the club's stands and their names. Nothing changes while it is shown.
 */
export function standInBoard(now: number): BoardRadio {
  const { myNodeNum, nodes, checkIns, stands, names } = screenshotBoard(now);
  return {
    client: { on: never, myNodeNum, nodes, state: 'ready' },
    board: { on: never, all: checkIns, checkedOutAt: () => undefined },
    graceMinutes: SCREENSHOT_GRACE_MINUTES,
    stands,
    names,
  };
}
