/**
 * Safety state on the phone (docs/SPEC.md "Local data model": the phone's SQLite database is the
 * source of truth in the field). Our check-in, an Ask for a Hand still waiting to be seen, the
 * overdue monitor's "Still out?" prompt and sent alerts, and the check-ins the board has heard are
 * kept, so a relaunch (the OS killed the app), a new radio link (re-paired, another radio) or a
 * switch of club neither drops them nor silently stops them.
 *
 * The app implements SafetyStore (SQLite); core never touches storage directly (as PartyStore).
 * It holds no channel keys. Never log it: a help note is something the hunter typed.
 */
import type { CheckInBoard, CheckInController, MemberCheckIn, OpenCheckIn } from './checkIn';
import type { HelpRequester, SavedHelp } from './help';
import type { OverdueMonitor, OverdueState } from './overdue';

export interface SafetySnapshot {
  checkIn: OpenCheckIn | null;
  help: SavedHelp | null;
  overdue: OverdueState;
  /** Others' open check-ins, and the group (club id, or the party) they were heard in. */
  board: { group: string; checkIns: MemberCheckIn[] };
}

export interface SafetyStore {
  load(): Promise<SafetySnapshot | null>;
  save(snapshot: SafetySnapshot): Promise<void>;
}

/** In-memory SafetyStore: tests, previews, and the default when the app gives none. */
export class MemorySafetyStore implements SafetyStore {
  saves = 0;
  constructor(private snapshot: SafetySnapshot | null = null) {}

  async load(): Promise<SafetySnapshot | null> {
    return this.snapshot && copy(this.snapshot);
  }

  async save(snapshot: SafetySnapshot): Promise<void> {
    this.saves++;
    this.snapshot = copy(snapshot);
  }
}

/** The snapshot is plain JSON (what the SQLite store writes), so a JSON round trip copies it. */
const copy = (s: SafetySnapshot): SafetySnapshot => JSON.parse(JSON.stringify(s));

export interface SafetyKeeperOptions {
  store: SafetyStore;
  checkIns: CheckInController;
  help: HelpRequester;
  overdue: OverdueMonitor;
  board: CheckInBoard;
  /**
   * Who the board hears now: a club id, or the party. Heard check-ins come back only into the same
   * group; our own check-in and Ask for a Hand always come back (they are the hunter's own).
   */
  group: string;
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

  private async restore(): Promise<void> {
    const { store, checkIns, help, overdue, board, group } = this.opts;
    const saved = await store.load().catch(() => null);
    if (this.disposed) return;
    if (saved) {
      // The monitor first, so the check-in coming back finds the alerts already sent and the
      // prompt's time; the check-in before the Ask for a Hand, which carries its place.
      overdue.restore(saved.overdue);
      if (saved.board.group === group) board.restore(saved.board.checkIns);
      if (saved.checkIn) checkIns.restore(saved.checkIn);
      if (saved.help) help.resume(saved.help);
    }
    this.offs = [
      checkIns.on('change', this.save),
      help.on('change', this.save),
      overdue.on('state', this.save),
      board.on('change', this.save),
    ];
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
    const { checkIns, help, overdue, board, group } = this.opts;
    return {
      checkIn: checkIns.current,
      help: help.saved,
      overdue: overdue.state,
      board: { group, checkIns: board.all },
    };
  }
}
