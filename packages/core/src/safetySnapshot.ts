/**
 * The safety state kept on the phone (SafetyKeeper, safetyStore.ts), and how a kept snapshot is
 * read back. It holds no channel keys. Never log it: a help note is something a hunter typed.
 */
import {
  AppMessageType,
  CheckInMode,
  HelpAnswer,
  isEncodable,
  type AppMessage,
  type HelpReply,
} from '@huntclub/mesh';
import { isRecord, LOCATION_POLICIES } from '@huntclub/shared';
import { placementProblem, type Placement } from './placement';
import type { MemberCheckIn, MemberCheckOut, OwnCheckOut } from './memberCheckIn';
import type { OpenCheckIn } from './openCheckIn';
import type { SavedHelp } from './helpState';
import type { HelpRef, HelpResponse } from './helpAnswers';
import type { HeardHelp, HelpInboxState } from './heardHelp';
import type { PendingHelpReply } from './helpReplies';
import type { OverdueState, SelfPromptEvent } from './overdueRules';
import { OUTBOX_TYPES, type OutboxMessage } from './safetyOutbox';
import { isReplyRoute } from './replyRoute';

export interface SafetySnapshot {
  checkIn: OpenCheckIn | null;
  /**
   * Our latest CheckOut, so a late OverdueAlert about the check-in it ended never stands for the
   * next one after a relaunch. Absent when we have not checked out, or in a snapshot written
   * before it was kept.
   */
  checkOut?: OwnCheckOut;
  /**
   * Our CheckIn, CheckOut and HelpEnded not out yet (the safety outbox), oldest first. Absent in a
   * snapshot written before it was kept.
   */
  outbox?: OutboxMessage[];
  help: SavedHelp | null;
  overdue: OverdueState;
  /**
   * Others' open check-ins and latest check-outs, and the group (club id, or the party) they were
   * heard in. `checkOuts` is absent in a snapshot written before it was kept.
   */
  board: { group: string; checkIns: MemberCheckIn[]; checkOuts?: MemberCheckOut[] };
  /**
   * Others' Ask for a Hand not closed yet, and those closed, with the group they were heard in.
   * Absent in a snapshot written before it was kept.
   */
  helpInbox?: { group: string } & HelpInboxState;
}

// ---- Reading a kept snapshot back ----
//
// The snapshot is JSON on the phone, written by whichever build last ran: an older build left out
// what it did not keep yet, and a damaged row can hold anything. It is read back here, once, for
// every store, so a part that can't be read is left out (or an entry dropped, or a damaged
// optional field dropped) and the rest still comes back. Nothing in it is ever logged.

type Check = (value: unknown) => boolean;
/** Each field's check. */
type Fields = Readonly<Record<string, Check>>;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
const isLatLon: Check = (value) => isRecord(value) && isNumber(value.lat) && isNumber(value.lon);
const isListOf =
  (check: Check): Check =>
  (value) =>
    Array.isArray(value) && value.every(check);
const oneOf =
  (values: readonly unknown[]): Check =>
  (value) =>
    values.includes(value);
const enumValues = (e: object): readonly unknown[] => Object.values(e).filter(isNumber);
/** A check-in mode this build knows (a newer build's would draw as nothing). */
const isKnownMode = oneOf(enumValues(CheckInMode));
/** What a check-in shares, or a club's policy (a newer build's unknown one reads as absent). */
const isLocationPolicy = oneOf(LOCATION_POLICIES);
/** A property and zone by mesh id (both optional). */
const isZoneWhere: Check = (value) =>
  isRecord(value) &&
  (value.propertyId === undefined || isNumber(value.propertyId)) &&
  (value.zoneId === undefined || isNumber(value.zoneId));

/**
 * `value` as a T when every `required` field passes its check, with each `optional` field that
 * fails its check dropped (read as absent); else undefined.
 */
function readRecord<T>(value: unknown, required: Fields, optional: Fields = {}): T | undefined {
  if (!isRecord(value)) return undefined;
  if (!Object.entries(required).every(([field, ok]) => ok(value[field]))) return undefined;
  const out = { ...value };
  for (const [field, ok] of Object.entries(optional)) {
    if (out[field] !== undefined && !ok(out[field])) delete out[field];
  }
  return out as T;
}

/** The entries of `value` that `read` accepts (none when it is not a list). */
function listOf<T>(value: unknown, read: (entry: unknown) => T | undefined): T[] {
  return Array.isArray(value)
    ? value.map(read).filter((entry): entry is T => entry !== undefined)
    : [];
}

/**
 * A saved place's zone under the key it was saved with before zones (`areaId`, the same mesh id),
 * as `zoneId`: a check-in open across the app update stays open.
 */
function withZoneId(value: unknown): unknown {
  if (!isRecord(value) || !('areaId' in value)) return value;
  const { areaId, ...rest } = value;
  return { zoneId: areaId, ...rest };
}

const readPlacement = (value: unknown): Placement | undefined => {
  const placement = readRecord<Placement>(
    withZoneId(value),
    { mode: isKnownMode },
    { standId: isNumber, zoneId: isNumber, pin: isLatLon, name: isString },
  );
  return placement && !placementProblem(placement) ? placement : undefined;
};

function readOpenCheckIn(value: unknown): OpenCheckIn | null {
  const open = readRecord<OpenCheckIn>(
    value,
    { messageId: isNumber, checkedInAt: isNumber },
    {
      modeSince: isNumber,
      until: isNumber,
      policy: isLocationPolicy,
      share: isLocationPolicy,
      where: isZoneWhere,
    },
  );
  const placement = open && readPlacement(open.placement);
  if (!open || !placement) return null;
  // A check-in kept without its mode time starts the mode with the check-in.
  return { ...open, placement, modeSince: open.modeSince ?? open.checkedInAt };
}

const readOwnCheckOut = (value: unknown): OwnCheckOut | undefined =>
  readRecord<OwnCheckOut>(value, { checkInId: isNumber, sentAt: isNumber }, { id: isNumber });

/** Any node: a kept outbox message has no sender, and goes out from our node as it is then. */
const SOME_NODE = 1;

/** Sent again as it is: only one this build can still put on the air comes back. */
const readOutboxMessage = (value: unknown): OutboxMessage | undefined =>
  isRecord(value) &&
  OUTBOX_TYPES.some((type) => type === value.type) &&
  isEncodable({ ...value, sender: SOME_NODE } as unknown as AppMessage)
    ? (value as unknown as OutboxMessage)
    : undefined;

const readResponse = (value: unknown): HelpResponse | undefined =>
  readRecord<HelpResponse>(
    value,
    { member: isNumber, answer: oneOf(enumValues(HelpAnswer)), heardAt: isNumber },
    { time: isNumber },
  );
const readResponses = (value: unknown): HelpResponse[] | undefined =>
  value === undefined ? undefined : listOf(value, readResponse);

/** `value` with its `responses` list read entry by entry (a damaged answer dropped). */
function withResponses<T extends { responses?: HelpResponse[] }>(value: T): T {
  const responses = readResponses(value.responses);
  const { responses: _kept, ...rest } = value;
  return (responses ? { ...rest, responses } : rest) as T;
}

function readHelp(value: unknown): SavedHelp | null {
  const help = readRecord<SavedHelp>(
    value,
    { id: isNumber, attempts: isNumber, startedAt: isNumber },
    {
      note: isString,
      status: oneOf(['sending', 'acknowledged'] satisfies SavedHelp['status'][]),
      acknowledgedBy: isListOf(isNumber),
    },
  );
  return help ? withResponses(help) : null;
}

function readOverdue(value: unknown): OverdueState {
  const state = isRecord(value) ? value : {};
  const prompt = readRecord<SelfPromptEvent>(state.selfPrompt, {
    overdueAt: isNumber,
    alertAt: isNumber,
  });
  return {
    alerted: listOf(state.alerted, (key) => (isString(key) ? key : undefined)),
    selfPrompt: prompt ?? null,
  };
}

const readMemberCheckIn = (value: unknown): MemberCheckIn | undefined =>
  readRecord<MemberCheckIn>(
    withZoneId(value),
    { node: isNumber, mode: isKnownMode, checkInId: isNumber, since: isNumber },
    {
      standId: isNumber,
      zoneId: isNumber,
      pin: isLatLon,
      until: isNumber,
      sentAt: isNumber,
      heardAt: isNumber,
      share: isLocationPolicy,
      propertyId: isNumber,
      zoneHeardAt: isNumber,
      zoneSentAt: isNumber,
      positionsFrom: isNumber,
      party: isString,
    },
  );

const readMemberCheckOut = (value: unknown): MemberCheckOut | undefined =>
  readRecord<MemberCheckOut>(
    value,
    { node: isNumber, heardAt: isNumber },
    { checkInId: isNumber, sentAt: isNumber, party: isString },
  );

function readBoard(value: unknown): SafetySnapshot['board'] | null {
  if (!isRecord(value) || !isString(value.group)) return null;
  return {
    group: value.group,
    checkIns: listOf(value.checkIns, readMemberCheckIn),
    checkOuts: listOf(value.checkOuts, readMemberCheckOut),
  };
}

const readHeardHelp = (value: unknown): HeardHelp | undefined => {
  const help = readRecord<HeardHelp>(
    value,
    { id: isNumber, sender: isNumber, heardAt: isNumber },
    {
      pin: isLatLon,
      pinAt: isNumber,
      note: isString,
      seen: isBoolean,
      endedAt: isNumber,
      party: isString,
      replyRoute: isReplyRoute,
    },
  );
  if (!help) return undefined;
  const checkIn = help.checkIn === undefined ? undefined : readMemberCheckIn(help.checkIn);
  const { checkIn: _kept, ...rest } = withResponses(help);
  return checkIn ? { ...rest, checkIn } : rest;
};

/** Sent again as it is: only a reply that can still go on the air comes back. */
const isSendableReply: Check = (reply) =>
  isRecord(reply) &&
  reply.type === AppMessageType.HelpReply &&
  isEncodable(reply as unknown as HelpReply);
const pendingReplyFields = { packetId: isNumber, attempts: isNumber, reply: isSendableReply };
const readPendingReply = (value: unknown): PendingHelpReply | undefined =>
  readRecord<PendingHelpReply>(value, pendingReplyFields, { route: isReplyRoute });

function readHelpInbox(value: unknown): SafetySnapshot['helpInbox'] {
  if (!isRecord(value) || !isString(value.group)) return undefined;
  return {
    group: value.group,
    open: listOf(value.open, readHeardHelp),
    closed: listOf(value.closed, (ref) =>
      readRecord<HelpRef>(ref, { sender: isNumber, id: isNumber }),
    ),
    replying: listOf(value.replying, readPendingReply),
  };
}

/**
 * A kept snapshot as this build can use it, from whatever was stored (SafetyKeeper reads every
 * store's through it): each part an older build left out, or that can't be read, comes back empty,
 * and an entry that can't be read is dropped. Null when nothing in it can be read.
 */
export function parseSafetySnapshot(raw: unknown): SafetySnapshot | null {
  if (!isRecord(raw)) return null;
  const board = readBoard(raw.board);
  const helpInbox = readHelpInbox(raw.helpInbox);
  const checkOut = readOwnCheckOut(raw.checkOut);
  const outbox = listOf(raw.outbox, readOutboxMessage);
  return {
    checkIn: readOpenCheckIn(raw.checkIn),
    ...(checkOut ? { checkOut } : {}),
    ...(outbox.length ? { outbox } : {}),
    help: readHelp(raw.help),
    overdue: readOverdue(raw.overdue),
    // A board that can't be read belongs to no group: nothing of it comes back.
    board: board ?? { group: '', checkIns: [] },
    ...(helpInbox ? { helpInbox } : {}),
  };
}
