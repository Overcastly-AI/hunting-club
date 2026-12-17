/**
 * Safety state on the phone (docs/SPEC.md "Local data model": the phone's SQLite database is the
 * source of truth in the field). Our check-in, our check-out, extension or "I'm OK" not out yet
 * (the safety outbox), an Ask for a Hand still waiting to be seen, the
 * overdue monitor's "Still out?" prompt and sent alerts, the check-ins the board has heard and
 * others' Ask for a Hand not closed yet (with our answer to one, while it is still being sent) are
 * kept, so a relaunch (the OS killed the app), a new radio link (re-paired, another radio) or a
 * switch of club neither drops them nor silently stops them.
 *
 * The app implements SafetyStore (SQLite); core never touches storage directly (as PartyStore).
 * It holds no channel keys. Never log it: a help note is something a hunter typed.
 */
import { promised } from '@huntclub/shared';
import type { CheckInController } from './checkIn';
import type { CheckInBoard } from './checkInBoard';
import { jsonCopy } from './context';
import type { HelpRequester } from './help';
import type { HelpInbox } from './helpInbox';
import type { Heard, HeardFilter } from './heardIn';
import { checkInHeard } from './memberCheckIn';
import { helpHeard } from './heardHelp';
import type { OverdueMonitor } from './overdue';
import type { ReceiptService } from './receipts';
import { parseSafetySnapshot, type SafetySnapshot } from './safetySnapshot';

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
    // Before the check-in, whose CheckIn sent since (a policy learned meanwhile) is newer.
    if (saved.outbox?.length) checkIns.outbox.restore(saved.outbox);
    if (saved.board.group === group) {
      board.restore(saved.board.checkIns, saved.board.checkOuts);
    }
    if (saved.helpInbox?.group === group) {
      // Receipted when first heard: no second receipt within the repeat window, and a retry
      // after it gets one, as before the relaunch (a receipt can be lost).
      for (const { sender, id } of helpInbox.restore(saved.helpInbox)) {
        receipts.alreadyAnswered(sender, id);
      }
    }
    if (saved.checkIn) checkIns.restore(saved.checkIn);
    if (saved.help) help.resume(saved.help);
    if (saved.helpEnded) help.ending.restore(saved.helpEnded);
  }

  private subscribe(): void {
    const { checkIns, help, overdue, board, helpInbox } = this.opts;
    this.offs = [
      checkIns.on('change', this.save),
      checkIns.outbox.on('change', this.save),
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
    const helpEnded = help.ending.kept;
    return {
      checkIn: checkIns.current,
      ...(checkOut ? { checkOut } : {}),
      outbox: checkIns.outbox.unsent,
      help: help.saved,
      ...(helpEnded ? { helpEnded } : {}),
      overdue: overdue.state,
      board: { group, checkIns: board.all, checkOuts: board.checkedOut },
      helpInbox: { group, ...helpInbox.state },
    };
  }
}
