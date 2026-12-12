/**
 * Safety state on the phone (docs/SPEC.md "Local data model": the phone's SQLite database is the
 * source of truth in the field). Our check-in, an Ask for a Hand still waiting to be seen, the
 * overdue monitor's "Still out?" prompt and sent alerts, the check-ins the board has heard and
 * others' Ask for a Hand not closed yet (with our answer to one, while it is still being sent) are
 * kept, so a relaunch (the OS killed the app), a new radio link (re-paired, another radio) or a
 * switch of club neither drops them nor silently stops them.
 *
 * The app implements SafetyStore (SQLite); core never touches storage directly (as PartyStore).
 * It holds no channel keys. Never log it: a help note is something a hunter typed.
 */
import {
  AppMessageType,
  CheckInMode,
  HelpAnswer,
  isEncodable,
  type HelpReply,
} from '@huntclub/mesh';
import { LOCATION_POLICIES, promised } from '@huntclub/shared';
import {
  checkInHeard,
  placementProblem,
  type CheckInBoard,
  type CheckInController,
  type MemberCheckIn,
  type MemberCheckOut,
  type OpenCheckIn,
  type OwnCheckOut,
  type Placement,
} from './checkIn';
import { jsonCopy } from './context';
import type { HelpRequester, SavedHelp } from './help';
import type { HelpRef, HelpResponse } from './helpAnswers';
import {
  helpHeard,
  type HeardHelp,
  type HelpInbox,
  type HelpInboxState,
  type PendingHelpReply,
} from './helpInbox';
import type { Heard, HeardFilter } from './heardIn';
import type { OverdueMonitor, OverdueState, SelfPromptEvent } from './overdue';
import type { ReceiptService } from './receipts';

export interface SafetySnapshot {
  checkIn: OpenCheckIn | null;
  /**
   * Our latest CheckOut, so a late OverdueAlert about the check-in it ended never stands for the
   * next one after a relaunch. Absent when we have not checked out, or in a snapshot written
   * before it was kept.
   */
  checkOut?: OwnCheckOut;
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

type Json = Record<string, unknown>;
type Check = (value: unknown) => boolean;
/** Each field's check. */
type Fields = Readonly<Record<string, Check>>;

const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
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
  readRecord<OwnCheckOut>(value, { checkInId: isNumber, sentAt: isNumber });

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
    },
  );
  if (!help) return undefined;
  const checkIn = help.checkIn === undefined ? undefined : readMemberCheckIn(help.checkIn);
  const { checkIn: _kept, ...rest } = withResponses(help);
  return checkIn ? { ...rest, checkIn } : rest;
};

const readPendingReply = (value: unknown): PendingHelpReply | undefined =>
  readRecord<PendingHelpReply>(value, {
    packetId: isNumber,
    attempts: isNumber,
    // Sent again as it is: only a reply that can still go on the air comes back.
    reply: (reply) =>
      isRecord(reply) &&
      reply.type === AppMessageType.HelpReply &&
      isEncodable(reply as unknown as HelpReply),
  });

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
  return {
    checkIn: readOpenCheckIn(raw.checkIn),
    ...(checkOut ? { checkOut } : {}),
    help: readHelp(raw.help),
    overdue: readOverdue(raw.overdue),
    // A board that can't be read belongs to no group: nothing of it comes back.
    board: board ?? { group: '', checkIns: [] },
    ...(helpInbox ? { helpInbox } : {}),
  };
}

/** `saved` without what `which` picks of what was heard (the rest as it is). */
function withoutHeard(saved: SafetySnapshot, which: HeardFilter): SafetySnapshot {
  const keep = <T>(list: readonly T[], heard: (entry: T) => Heard) =>
    list.filter((entry) => !which(heard(entry)));
  const { board, helpInbox } = saved;
  return {
    ...saved,
    board: {
      ...board,
      checkIns: keep(board.checkIns, checkInHeard),
      checkOuts: keep(board.checkOuts ?? [], (out) => out),
    },
    ...(helpInbox ? { helpInbox: { ...helpInbox, open: keep(helpInbox.open, helpHeard) } } : {}),
  };
}

export interface SafetyStore {
  load(): Promise<SafetySnapshot | null>;
  save(snapshot: SafetySnapshot): Promise<void>;
}

/** In-memory SafetyStore: tests, previews, and the default when the app gives none. */
export class MemorySafetyStore implements SafetyStore {
  saves = 0;
  constructor(private snapshot: SafetySnapshot | null = null) {}

  load(): Promise<SafetySnapshot | null> {
    return promised(() => this.snapshot && jsonCopy(this.snapshot));
  }

  save(snapshot: SafetySnapshot): Promise<void> {
    return promised(() => {
      this.saves++;
      this.snapshot = jsonCopy(snapshot);
    });
  }
}

export interface SafetyKeeperOptions {
  store: SafetyStore;
  checkIns: CheckInController;
  help: HelpRequester;
  overdue: OverdueMonitor;
  board: CheckInBoard;
  helpInbox: HelpInbox;
  /** Told about the others' Ask for a Hand that come back, so none is receipted twice. */
  receipts: Pick<ReceiptService, 'alreadyAnswered'>;
  /**
   * Who the board hears now: a club id, or the party. Heard check-ins and others' Ask for a Hand
   * come back only into the same group; our own check-in and Ask for a Hand always come back (they
   * are the hunter's own).
   */
  group: string;
  /**
   * What of the kept state was heard in a party this phone is no longer in (heardIn.ts
   * heardOutsideParty), once the saved party is back: it never comes back, and goes from the
   * store. Default: everything kept in the same group comes back.
   */
  stale?: Promise<HeardFilter | undefined>;
}

/**
 * Puts the kept safety state back into a new set of services, then keeps it up to date on every
 * change. Something the services already started (a check-in made before the store answered) is
 * newer and wins. Writes go one at a time, the latest state last.
 */
export class SafetyKeeper {
  /** Settles once the kept state is back in the services (or there was none). */
  readonly restored: Promise<void>;
  private offs: (() => void)[] = [];
  private disposed = false;
  /** The kept state is back and every change is being kept. */
  private subscribed = false;
  private pending: SafetySnapshot | null = null;
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly opts: SafetyKeeperOptions) {
    this.restored = this.restore();
  }

  /** Settles once every change so far is written. */
  flushed(): Promise<void> {
    return this.writing;
  }

  /** Stops keeping (the services are going): what was written stays for the next ones. */
  dispose(): void {
    this.disposed = true;
    this.offs.forEach((off) => off());
    this.offs = [];
  }

  /**
   * The hunter left the group the board hears (a free party), and stays with these services.
   * Everything heard in it goes, here and in the store: the board's check-ins and check-outs,
   * others' Ask for a Hand (and our answers still being sent), and overdue alerts about others.
   * None of it would ever end: its check-outs and "I'm OK" are no longer heard.
   *
   * With `checkOut`, our own check-in to that group ends too: checked out at once, so its CheckOut
   * goes before the radio leaves the group's channel and they stop seeing us, and location sharing
   * stops (it is shared only while checked in). Our Ask for a Hand ends too, made during the
   * check-in or not, with its HelpEnded going while the party still hears it, and says why
   * (`endedBy: 'leftParty'`, for the hunter's note): after the radio leaves, nobody would hear it.
   * Without (a join refused as full: never in the group), our check-in and Ask for a Hand stay.
   *
   * With `heard`, only what it picks of what was heard goes (a party inside a club: what was heard
   * on the party's channel; the club's board is the club's), and overdue alerts only about those
   * whose check-ins went.
   *
   * Done at once when the kept state is back (so the CheckOut goes first), else as soon as it is.
   * Settles once it is written.
   */
  leaveGroup(opts: { checkOut: boolean; heard?: HeardFilter }): Promise<void> {
    if (this.subscribed) this.forget(opts);
    else void this.restored.then(() => this.forget(opts));
    return this.restored.then(() => this.flushed());
  }

  private forget({ checkOut, heard }: { checkOut: boolean; heard?: HeardFilter }): void {
    if (this.disposed) return;
    const { checkIns, help, overdue, board, helpInbox } = this.opts;
    if (checkOut) {
      // First, so it ends saying why (a check-out would end it without a reason).
      help.cancel('leftParty');
      if (checkIns.current) checkIns.checkOut();
    }
    const gone = board.clear(heard);
    helpInbox.clear(heard);
    overdue.forgetOthers(heard && ((node) => gone.includes(node)));
    // Written even when nothing here changed: the store may still hold what was heard.
    this.save();
  }

  private async restore(): Promise<void> {
    const { store, stale } = this.opts;
    const [raw, which] = await Promise.all([
      store.load().catch(() => null),
      // Not known (the saved party could not be read): everything comes back, as before.
      stale?.catch(() => undefined),
    ]);
    const saved = parseSafetySnapshot(raw);
    if (this.disposed) return;
    try {
      if (saved) this.put(which ? withoutHeard(saved, which) : saved);
    } finally {
      // Kept from here on whatever came back, so one bad part never stops the keeping.
      this.subscribe();
    }
  }

  /** Puts a kept snapshot back into the services. */
  private put(saved: SafetySnapshot): void {
    const { checkIns, help, overdue, board, helpInbox, receipts, group } = this.opts;
    // The monitor first, so the check-in coming back finds the alerts already sent and the
    // prompt's time; the check-in before the Ask for a Hand, which carries its place.
    overdue.restore(saved.overdue);
    if (saved.checkOut) checkIns.restoreCheckOut(saved.checkOut);
    if (saved.board.group === group) {
      board.restore(saved.board.checkIns, saved.board.checkOuts);
    }
    if (saved.helpInbox?.group === group) {
      // Receipted when first heard: heard again now, not receipted twice.
      for (const { sender, id } of helpInbox.restore(saved.helpInbox)) {
        receipts.alreadyAnswered(sender, id);
      }
    }
    if (saved.checkIn) checkIns.restore(saved.checkIn);
    if (saved.help) help.resume(saved.help);
  }

  private subscribe(): void {
    const { checkIns, help, overdue, board, helpInbox } = this.opts;
    this.offs = [
      checkIns.on('change', this.save),
      help.on('change', this.save),
      overdue.on('state', this.save),
      board.on('change', this.save),
      helpInbox.on('change', this.save),
    ];
    this.subscribed = true;
    this.save();
  }

  private readonly save = (): void => {
    if (this.disposed) return;
    const queued = this.pending !== null;
    this.pending = this.snapshot();
    if (queued) return;
    this.writing = this.writing.then(async () => {
      const next = this.pending;
      this.pending = null;
      if (next) await this.opts.store.save(next).catch(() => undefined);
    });
  };

  private snapshot(): SafetySnapshot {
    const { checkIns, help, overdue, board, helpInbox, group } = this.opts;
    const checkOut = checkIns.lastCheckOut;
    return {
      checkIn: checkIns.current,
      ...(checkOut ? { checkOut } : {}),
      help: help.saved,
      overdue: overdue.state,
      board: { group, checkIns: board.all, checkOuts: board.checkedOut },
      helpInbox: { group, ...helpInbox.state },
    };
  }
}
