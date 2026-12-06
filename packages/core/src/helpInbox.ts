/**
 * Other hunters' Ask for a Hand heard on this phone (docs/SPEC.md "Safety"), each one once
 * (sender + message id: retries reuse the id), with where the sender was checked in when it
 * arrived, until the hunter closes it. Core's SafetyKeeper keeps it on the phone, so one not yet
 * closed comes back after a relaunch, a new radio link or a club reload, exactly as it first
 * arrived, and one heard again is never a second alert.
 *
 * Seeing the alert (answering it or putting it away) does not close a request: it stays here,
 * so the hunter can open it again and change their answer ("Coming", "Can't come"; sent as a
 * HelpReply, the latest from a person wins) for as long as it is open. Everyone's answers are kept
 * with it. When the asker ends it ("I'm OK": a HelpEnded) it is marked ended; the hunter closes it.
 *
 * Never log it: a note is something the sender typed.
 */
import {
  AppMessageType,
  Emitter,
  appMessageKey,
  randomUint32,
  type AppMessage,
  type HelpAnswer,
  type LatLon,
  type SendHandle,
  type Unsubscribe,
} from '@huntclub/mesh';
import type { CheckInBoard, MemberCheckIn } from './checkIn';
import { KEPT_SAFETY_RECORDS } from './config';
import {
  jsonCopy,
  resolveContext,
  unixSeconds,
  type CoreContext,
  type ResolvedContext,
} from './context';
import {
  replyTo,
  responseOf,
  withLatestAnswer,
  type HelpRef,
  type HelpResponse,
} from './helpAnswers';

/** Another hunter's Ask for a Hand, as it first arrived. */
export interface HeardHelp {
  /** The request's message id (the same on every retry). */
  id: number;
  sender: number;
  /** When we first heard it (ms). */
  heardAt: number;
  /** Where the sender was, from the request itself. */
  pin?: LatLon;
  note?: string;
  /** The sender's check-in as the board had it when the request arrived (their stand or area). */
  checkIn?: MemberCheckIn;
  /** The hunter answered the alert or put it away: it is not shown full screen again. */
  seen?: boolean;
  /** Everyone's latest answer, ours included (helpAnswers.ts). */
  responses?: HelpResponse[];
  /** When the asker ended it ("I'm OK"), as heard here (ms). */
  endedAt?: number;
}

/** What the inbox keeps on the phone (core's SafetyKeeper). */
export interface HelpInboxState {
  /** Requests not closed yet, oldest first. */
  open: HeardHelp[];
  /** Requests the hunter closed, most recent last: heard again, they stay closed. */
  closed: HelpRef[];
}

export interface HelpInboxEvents {
  /** What `all` or `state` returns changed: a request heard, brought back or closed. */
  change: HeardHelp[];
}

export class HelpInbox extends Emitter<HelpInboxEvents> {
  private readonly ctx: ResolvedContext;
  private readonly open = new Map<string, HeardHelp>();
  private readonly closed = new Map<string, HelpRef>();
  private readonly off: Unsubscribe;

  /** `board` says where the sender is checked in when a request arrives. */
  constructor(
    ctx: CoreContext,
    private readonly board: Pick<CheckInBoard, 'get'>,
  ) {
    super();
    this.ctx = resolveContext(ctx);
    this.off = this.ctx.client.on('appMessage', ({ message }) => this.hear(message));
  }

  private hear(message: AppMessage): void {
    const me = this.ctx.client.myNodeNum;
    if (message.sender === me) return;
    switch (message.type) {
      case AppMessageType.HelpRequest: {
        const checkIn = this.board.get(message.sender);
        this.add({
          id: message.id,
          sender: message.sender,
          heardAt: this.ctx.now(),
          ...(message.pin ? { pin: message.pin } : {}),
          ...(message.note ? { note: message.note } : {}),
          ...(checkIn ? { checkIn: { ...checkIn } } : {}),
        });
        return;
      }
      case AppMessageType.HelpReply: {
        // Our own request's answers are the HelpRequester's.
        if (message.subject === me) return;
        const help = this.open.get(appMessageKey({ sender: message.subject, id: message.ackedId }));
        const reply = help && replyTo(message, help);
        if (help && reply) this.answered(help, responseOf(reply, this.ctx.now()));
        return;
      }
      case AppMessageType.HelpEnded: {
        const ref = { sender: message.sender, id: message.ackedId };
        const help = this.open.get(appMessageKey(ref));
        if (!help) {
          // Not heard (or closed already): a late copy of the request stays closed.
          this.close(ref);
          return;
        }
        if (help.endedAt !== undefined) return;
        help.endedAt = this.ctx.now();
        help.seen = true;
        this.emit('change', this.all);
        return;
      }
    }
  }

  /** Requests not closed yet, oldest first. */
  get all(): HeardHelp[] {
    return [...this.open.values()].map((h) => jsonCopy(h));
  }

  /** What to keep on the phone (see HelpInboxState). */
  get state(): HelpInboxState {
    return {
      open: this.all.slice(-KEPT_SAFETY_RECORDS),
      closed: [...this.closed.values()].slice(-KEPT_SAFETY_RECORDS).map((r) => ({ ...r })),
    };
  }

  /** The hunter answered the alert or put it away: it stays open, but is not alerted again. */
  markSeen(sender: number, id: number): void {
    const help = this.open.get(appMessageKey({ sender, id }));
    if (!help || help.seen) return;
    help.seen = true;
    this.emit('change', this.all);
  }

  /**
   * Answers an open request ("Coming", "Can't come"), or changes the answer: one HelpReply to the
   * whole group, so the asker and everyone else see it. Ours is the latest, so it replaces our
   * earlier answer here at once. Returns the send, or null for a request not open here.
   */
  answer(sender: number, id: number, answer: HelpAnswer): SendHandle | null {
    const help = this.open.get(appMessageKey({ sender, id }));
    const { client, random, now } = this.ctx;
    if (!help || !client.myNodeNum) return null;
    const reply = {
      type: AppMessageType.HelpReply,
      id: randomUint32(random),
      sender: client.myNodeNum,
      time: unixSeconds(now()),
      subject: sender,
      ackedId: id,
      answer,
    } as const;
    const handle = client.sendAppMessage(reply);
    help.seen = true;
    this.answered(help, responseOf(reply, now()));
    return handle;
  }

  /** The hunter closed it: it leaves the list, and is not brought back or alerted again. */
  dismiss(sender: number, id: number): void {
    if (!this.close({ sender, id })) return;
    this.emit('change', this.all);
  }

  /** Keeps `response` as that person's answer when it is their latest. */
  private answered(help: HeardHelp, response: HelpResponse): void {
    const next = withLatestAnswer(help.responses ?? [], response);
    if (!next) return;
    help.responses = next;
    this.emit('change', this.all);
  }

  /**
   * Takes back what was kept before a relaunch or a new radio link (core's SafetyKeeper): requests
   * still open, as they first arrived (even if these services heard one again before the store
   * answered), and those closed (closed stays closed). Returns the requests taken back.
   */
  restore(state: HelpInboxState): HelpRef[] {
    const me = this.ctx.client.myNodeNum;
    const taken: HelpRef[] = [];
    for (const ref of state.closed) {
      if (this.close(ref)) taken.push({ sender: ref.sender, id: ref.id });
    }
    for (const help of state.open) {
      const key = appMessageKey(help);
      if (help.sender === me || this.closed.has(key)) continue;
      this.open.set(key, jsonCopy(help));
      taken.push({ sender: help.sender, id: help.id });
    }
    if (taken.length) this.emit('change', this.all);
    return taken;
  }

  dispose(): void {
    this.off();
  }

  private add(help: HeardHelp): void {
    const key = appMessageKey(help);
    // Heard again on a new radio link (its de-duplication starts afresh): still one alert.
    if (this.open.has(key) || this.closed.has(key)) return;
    this.open.set(key, help);
    this.emit('change', this.all);
  }

  /** Marks it closed; false if it already was. */
  private close(ref: HelpRef): boolean {
    const key = appMessageKey(ref);
    if (this.closed.has(key)) return false;
    this.closed.set(key, { sender: ref.sender, id: ref.id });
    this.open.delete(key);
    return true;
  }
}
