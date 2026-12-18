/**
 * The other hunters' Ask for a Hand heard here, as HelpInbox (helpInbox.ts) keeps them: open
 * (oldest first) and closed by the hunter, each once by sender and message id, and what was kept on
 * the phone taken back (`restore`). HelpInbox hears the mesh; this keeps the book. Our answers
 * still being sent are HelpReplies' (helpReplies.ts): the book only stops or resumes them.
 */
import { appMessageKey, type HelpRequest } from '@huntclub/mesh';
import { KEPT_SAFETY_RECORDS, SECOND_MS } from './config';
import { jsonCopy } from './context';
import { mergeAnswers, withLatestAnswer, type HelpRef, type HelpResponse } from './helpAnswers';
import { helpHeard, type HeardHelp, type HelpInboxState } from './heardHelp';
import type { HeardFilter } from './heardIn';
import type { HelpReplies } from './helpReplies';

/** What the book runs on (HelpInbox gives it). */
export interface HelpBookDeps {
  readonly now: () => number;
  /** Our radio's node number (0 until linked). */
  readonly myNodeNum: () => number;
  /** Our answers still being sent. */
  readonly replies: Pick<
    HelpReplies,
    'stop' | 'stopKey' | 'stopAll' | 'has' | 'resume' | 'size' | 'pending'
  >;
  /** What `all` or `state` returns changed. */
  readonly changed: () => void;
}

/**
 * A request kept on the phone (`saved`) that these services also hold (`live`: heard again or
 * answered before the store answered): as it first arrived (the saved copy), with everyone's latest
 * answer from both (ours from here included), ended if either side heard the asker end it (the
 * first time it was heard), seen if the hunter saw it on either side, and the freshest pin either
 * side heard.
 */
function merged(saved: HeardHelp, live: HeardHelp): HeardHelp {
  const responses = mergeAnswers(saved.responses ?? [], live.responses ?? []);
  const endedAt = saved.endedAt ?? live.endedAt;
  // The freshest pin either heard.
  const pinned = live.pin && (live.pinAt ?? 0) > (saved.pinAt ?? 0) ? live : undefined;
  return {
    ...live,
    ...saved,
    ...(pinned ? { pin: pinned.pin, pinAt: pinned.pinAt } : {}),
    ...(saved.seen || live.seen ? { seen: true } : {}),
    ...(responses.length ? { responses } : {}),
    ...(endedAt !== undefined ? { endedAt } : {}),
  };
}

export class HelpBook {
  private readonly open = new Map<string, HeardHelp>();
  private readonly closed = new Map<string, HelpRef>();
  /**
   * When the asker ended a request we did not hold (ms), heard before the phone's kept requests
   * came back (a new radio link): if one of them is that request, it comes back ended, not dropped.
   */
  private readonly endedEarly = new Map<string, number>();

  constructor(private readonly deps: HelpBookDeps) {}

  /** Requests not closed yet, oldest first. */
  get all(): HeardHelp[] {
    return [...this.open.values()].map((h) => jsonCopy(h));
  }

  /** What to keep on the phone (see HelpInboxState). */
  get state(): HelpInboxState {
    return {
      open: this.all.slice(-KEPT_SAFETY_RECORDS),
      closed: [...this.closed.values()].slice(-KEPT_SAFETY_RECORDS).map((r) => ({ ...r })),
      replying: this.deps.replies.pending,
    };
  }

  /** The open request `ref` (held, not a copy), if any. */
  get(ref: HelpRef): HeardHelp | undefined {
    return this.open.get(appMessageKey(ref));
  }

  /** The open requests (held, not copies), oldest first. */
  openRequests(): IterableIterator<HeardHelp> {
    return this.open.values();
  }

  /** The hunter answered the alert or put it away: it stays open, but is not alerted again. */
  markSeen(ref: HelpRef): void {
    const help = this.get(ref);
    if (!help || help.seen) return;
    help.seen = true;
    this.deps.changed();
  }

  /** The hunter closed it: it leaves the list, and is not brought back or alerted again. */
  dismiss(ref: HelpRef): void {
    if (this.close(ref)) this.deps.changed();
  }

  /** Keeps `response` as that person's answer when it is their latest. */
  answered(help: HeardHelp, response: HelpResponse): void {
    const next = withLatestAnswer(help.responses ?? [], response);
    if (!next) return;
    help.responses = next;
    this.deps.changed();
  }

  /** The asker ended `help` (HelpEnded or check-out): no more alerting, our answer stops. */
  end(help: HeardHelp): boolean {
    if (help.endedAt !== undefined) return false;
    this.deps.replies.stop(help);
    help.endedAt = this.deps.now();
    help.seen = true;
    return true;
  }

  /**
   * The asker ended `ref`: ended here when open; else closed (a late copy of the request stays
   * closed), and, kept on the phone and not back yet, it comes back ended (`restore`).
   */
  endedByAsker(ref: HelpRef): void {
    const help = this.get(ref);
    if (!help) {
      if (this.close(ref)) this.endedEarlyAt(ref, this.deps.now());
      return;
    }
    if (this.end(help)) this.deps.changed();
  }

  add(help: HeardHelp): void {
    const key = appMessageKey(help);
    // Heard again on a new radio link (its de-duplication starts afresh): still one alert.
    if (this.open.has(key) || this.closed.has(key)) return;
    this.open.set(key, help);
    this.deps.changed();
  }

  /** A copy's pin and when its fix was taken (as of the copy's time, else now, less its age). */
  pinOf(m: HelpRequest): Pick<HeardHelp, 'pin' | 'pinAt'> {
    if (!m.pin) return {};
    const sentAt = m.time ? m.time * SECOND_MS : this.deps.now();
    return { pin: m.pin, pinAt: sentAt - (m.pinAge ?? 0) * SECOND_MS };
  }

  /**
   * Another copy of a request open here: its pin replaces ours when its fix is fresher. Nothing
   * else changes (still one alert, seen or not). False when the request is not open here.
   */
  freshenPin(m: HelpRequest): boolean {
    if (m.sender === this.deps.myNodeNum()) return false;
    const help = this.get(m);
    if (!help) return false;
    const { pin, pinAt } = this.pinOf(m);
    if (pin && pinAt !== undefined && (!help.pin || pinAt > (help.pinAt ?? 0))) {
      Object.assign(help, { pin, pinAt });
      this.deps.changed();
    }
    return true;
  }

  /**
   * Takes back what was kept (HelpInbox.restore): requests still open, as they first arrived, and
   * those closed (closed stays closed), merged with one held here (see `merged`), back ended when
   * the asker ended it here meanwhile, oldest first; then our answers not acked yet. Returns the
   * requests taken back.
   */
  restore(state: HelpInboxState): HelpRef[] {
    const taken: HelpRef[] = [];
    for (const ref of state.closed) {
      // Closed by the hunter: it stays closed, even if the asker ended it here meanwhile.
      this.endedEarly.delete(appMessageKey(ref));
      if (this.close(ref)) taken.push({ sender: ref.sender, id: ref.id });
    }
    for (const help of state.open) {
      if (this.takeBack(help)) taken.push({ sender: help.sender, id: help.id });
    }
    this.endedEarly.clear();
    this.sortOpen();
    const resumed = this.resumeReplies(state);
    if (taken.length || resumed) this.deps.changed();
    return taken;
  }

  /**
   * Forgets every request heard, open or closed, and stops sending our answers (HelpInbox.clear).
   * With `which`, only the open requests it picks, and our answers to them (closed ones stay closed).
   */
  clear(which?: HeardFilter): void {
    const { replies } = this.deps;
    const gone = [...this.open].filter(([, help]) => !which || which(helpHeard(help)));
    const had = gone.length > 0 || (!which && (this.closed.size > 0 || replies.size > 0));
    for (const [key] of gone) {
      this.open.delete(key);
      replies.stopKey(key);
    }
    if (!which) {
      replies.stopAll();
      this.closed.clear();
      this.endedEarly.clear();
    }
    if (had) this.deps.changed();
  }

  /** One kept open request back in the book (see `restore`); false when it is not taken back. */
  private takeBack(help: HeardHelp): boolean {
    const key = appMessageKey(help);
    if (help.sender === this.deps.myNodeNum()) return false;
    const endedEarly = this.endedEarly.get(key);
    if (this.closed.has(key)) {
      if (endedEarly === undefined) return false;
      // Ended here before it came back: back as ended (as if heard after), for the hunter to close.
      this.closed.delete(key);
    }
    const live = this.open.get(key);
    const back = live ? merged(jsonCopy(help), live) : jsonCopy(help);
    if (endedEarly !== undefined && back.endedAt === undefined) {
      Object.assign(back, { endedAt: endedEarly, seen: true });
    }
    // Ended (on either side): our answer no longer matters.
    if (back.endedAt !== undefined) this.deps.replies.stop(back);
    this.open.set(key, back);
    return true;
  }

  /** Our kept answers sent again, to requests still asking; true when any was. */
  private resumeReplies(state: HelpInboxState): boolean {
    const { replies } = this.deps;
    let resumed = false;
    for (const kept of state.replying ?? []) {
      const key = appMessageKey({ sender: kept.reply.subject, id: kept.reply.ackedId });
      const help = this.open.get(key);
      // Only to a request still asking, and not when we answered it again here already (newer).
      if (!help || help.endedAt !== undefined || replies.has(key)) continue;
      replies.resume(key, kept);
      resumed = true;
    }
    return resumed;
  }

  /** Remembers when the asker ended `ref`, a request not held here, until `restore` (bounded). */
  private endedEarlyAt(ref: HelpRef, at: number): void {
    this.endedEarly.set(appMessageKey(ref), at);
    if (this.endedEarly.size <= KEPT_SAFETY_RECORDS) return;
    const [oldest] = this.endedEarly.keys();
    this.endedEarly.delete(oldest!);
  }

  /** Puts the open requests back in order, oldest first (a request heard live keeps its place). */
  private sortOpen(): void {
    const sorted = [...this.open].sort(([, a], [, b]) => a.heardAt - b.heardAt);
    this.open.clear();
    for (const [key, help] of sorted) this.open.set(key, help);
  }

  /** Marks it closed; false if it already was. */
  private close(ref: HelpRef): boolean {
    const key = appMessageKey(ref);
    if (this.closed.has(key)) return false;
    this.deps.replies.stop(ref);
    this.closed.set(key, { sender: ref.sender, id: ref.id });
    this.open.delete(key);
    return true;
  }
}
