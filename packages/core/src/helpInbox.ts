/**
 * Other hunters' Ask for a Hand heard on this phone (docs/SPEC.md "Safety"), each one once
 * (sender + message id: retries reuse the id), with where the sender was checked in when it
 * arrived, until the hunter closes it. Core's SafetyKeeper keeps it on the phone, so one not yet
 * closed comes back after a relaunch, a new radio link or a club reload, exactly as it first
 * arrived, and one heard again is never a second alert. Its pin follows the freshest copy heard
 * (each copy carries the sender's freshest fix and its age, `pinAge`): a later copy with a fresher
 * fix moves the pin, quietly (same request, no new alert).
 *
 * Seeing the alert (answering it or putting it away) does not close a request: it stays here,
 * so the hunter can open it again and change their answer ("Coming", "Can't come"; sent as a
 * HelpReply, the latest from a person wins) for as long as it is open. Everyone's answers are kept
 * with it. When the asker ends it ("I'm OK": a HelpEnded) or checks out (a CheckOut sent after it,
 * or ending the check-in it was made from) it is marked ended; the hunter closes it.
 *
 * Our answer must arrive: it is sent again on the must-arrive schedule (retry.ts) until the radio
 * reports it went out (its ack), under the same packet id, so a phone that heard an earlier copy
 * drops the repeat (MeshClient de-duplicates on sender and packet id). It stops early when we
 * change the answer (the new one takes over), the asker ends the request or the hunter closes it.
 * An answer not acked yet is kept with the rest (SafetyKeeper), so after a relaunch or a new radio
 * link it is sent again, under the same packet id, as soon as the radio is ready.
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
  type HelpReply,
  type HelpRequest,
  type LatLon,
  type SendHandle,
  type Unsubscribe,
} from '@huntclub/mesh';
import { endedByCheckOut, type CheckInBoard, type MemberCheckIn } from './checkIn';
import { CORE_CONFIG, KEPT_SAFETY_RECORDS, SECOND_MS } from './config';
import {
  jsonCopy,
  resolveContext,
  unixSeconds,
  type CoreContext,
  type ResolvedContext,
} from './context';
import {
  mergeAnswers,
  replyTo,
  responseOf,
  withLatestAnswer,
  type HelpRef,
  type HelpResponse,
} from './helpAnswers';
import type { Heard, HeardFilter, PartyOfPacket } from './heardIn';
import { Retrier, type HelpRetrySchedule } from './retry';

/** Another hunter's Ask for a Hand, as it first arrived. */
export interface HeardHelp {
  /** The request's message id (the same on every retry). */
  id: number;
  sender: number;
  /** When we first heard it (ms). */
  heardAt: number;
  /** The request's own time (Unix seconds), when it had one: a later CheckOut of theirs ends it. */
  sentAt?: number;
  /** Where the sender was, from the freshest copy of the request heard. */
  pin?: LatLon;
  /**
   * When the pin's fix was taken (ms, the sender's clock): its age, "x min ago". Absent in one
   * kept before it was.
   */
  pinAt?: number;
  note?: string;
  /** The sender's check-in as the board had it when the request arrived (their stand or zone). */
  checkIn?: MemberCheckIn;
  /** The hunter answered the alert or put it away: it is not shown full screen again. */
  seen?: boolean;
  /** Everyone's latest answer, ours included (helpAnswers.ts). */
  responses?: HelpResponse[];
  /** When the asker ended it ("I'm OK"), as heard here (ms). */
  endedAt?: number;
  /** The party it was heard in (heardIn.ts); absent in one kept before it was. */
  party?: string;
}

/** A request as something heard (heardIn.ts): about its sender. */
export const helpHeard = (help: HeardHelp): Heard => ({
  node: help.sender,
  heardAt: help.heardAt,
  ...(help.party !== undefined ? { party: help.party } : {}),
});

/** What the inbox keeps on the phone (core's SafetyKeeper). */
export interface HelpInboxState {
  /** Requests not closed yet, oldest first. */
  open: HeardHelp[];
  /** Requests the hunter closed, most recent last: heard again, they stay closed. */
  closed: HelpRef[];
  /** Our answers still being sent (the radio has not acked them). Absent in older snapshots. */
  replying?: PendingHelpReply[];
}

/** Our answer to a request, still being sent until the radio acks it. */
export interface PendingHelpReply {
  reply: HelpReply;
  /** The packet id every copy goes out under. */
  packetId: number;
  /** Copies sent so far. */
  attempts: number;
}

export interface HelpInboxEvents {
  /**
   * What `all` or `state` returns changed: a request heard, brought back or closed, or our answer
   * still being sent (another copy, or it got out).
   */
  change: HeardHelp[];
  /** The hunter answered (or changed their answer to) this request here. */
  answered: HelpRef;
}

/** An answer being sent: what is kept, and what sends it. */
interface Replying {
  reply: HelpReply;
  /** Set by the first copy, then every copy reuses it. */
  packetId?: number;
  attempts: number;
  retrier: Retrier;
  /** Waiting for the radio before sending a kept answer again. */
  offReady?: Unsubscribe;
  /** The latest copy sent. */
  latest?: SendHandle;
}

export class HelpInbox extends Emitter<HelpInboxEvents> {
  private readonly ctx: ResolvedContext;
  private readonly open = new Map<string, HeardHelp>();
  private readonly closed = new Map<string, HelpRef>();
  /**
   * When the asker ended a request we did not hold (ms), heard before the phone's kept requests
   * came back (a new radio link): if one of them is that request, it comes back ended, not dropped.
   */
  private readonly endedEarly = new Map<string, number>();
  /** Our latest answer to each request, still being sent until the radio acks it. */
  private readonly replying = new Map<string, Replying>();
  private readonly schedule: HelpRetrySchedule;
  private readonly off: Unsubscribe;

  /**
   * `board` says where the sender is checked in when a request arrives; `schedule` overrides the
   * must-arrive retry schedule for our answers (tests); `partyOf` notes the party each request was
   * heard in (none: not noted).
   */
  constructor(
    ctx: CoreContext,
    private readonly board: Pick<CheckInBoard, 'get'>,
    schedule: Partial<HelpRetrySchedule> = {},
    partyOf?: PartyOfPacket,
  ) {
    super();
    this.ctx = resolveContext(ctx);
    this.schedule = { ...CORE_CONFIG.help, ...schedule };
    const { client } = this.ctx;
    const offs = [
      client.on('appMessage', (e) => this.hear(e.message, partyOf?.(e))),
      // A retry of a request: only its pin, when fresher.
      client.on('appMessageRepeat', ({ message }) => {
        if (message.type === AppMessageType.HelpRequest) this.freshenPin(message);
      }),
    ];
    this.off = () => offs.forEach((off) => off());
  }

  private hear(message: AppMessage, party: string | undefined): void {
    const me = this.ctx.client.myNodeNum;
    if (message.sender === me) return;
    switch (message.type) {
      case AppMessageType.HelpRequest: {
        // Heard again on a new radio link (its de-duplication starts afresh): only a fresher pin.
        if (this.freshenPin(message)) return;
        const checkIn = this.board.get(message.sender);
        this.add({
          id: message.id,
          sender: message.sender,
          heardAt: this.ctx.now(),
          ...(message.time !== undefined ? { sentAt: message.time } : {}),
          ...this.pinOf(message),
          ...(message.note ? { note: message.note } : {}),
          ...(checkIn ? { checkIn: { ...checkIn } } : {}),
          ...(party !== undefined ? { party } : {}),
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
          // Not heard (or closed already): a late copy of the request stays closed. Kept on the
          // phone and not back yet, it comes back ended (`restore`).
          if (this.close(ref)) this.endedEarlyAt(ref, this.ctx.now());
          return;
        }
        if (this.end(help)) this.emit('change', this.all);
        return;
      }
      case AppMessageType.CheckOut: {
        // Checking out ends the asker's requests as "I'm OK" does (their HelpEnded may be lost),
        // but only those from the check-in it ended or sent at or before it: a late copy of an
        // older check-out never ends a newer request.
        const out = {
          ...(message.checkInId !== undefined ? { checkInId: message.checkInId } : {}),
          ...(message.time !== undefined ? { sentAt: message.time } : {}),
        };
        let ended = false;
        for (const help of this.open.values()) {
          if (help.sender !== message.sender) continue;
          if (!endedByCheckOut(out, help.checkIn?.checkInId, help.sentAt)) continue;
          if (this.end(help)) ended = true;
        }
        if (ended) this.emit('change', this.all);
        return;
      }
    }
  }

  /** The asker ended `help` (HelpEnded or check-out): no more alerting, our answer stops. */
  private end(help: HeardHelp): boolean {
    if (help.endedAt !== undefined) return false;
    this.stopReplying(help);
    help.endedAt = this.ctx.now();
    help.seen = true;
    return true;
  }

  /** Requests not closed yet, oldest first. */
  get all(): HeardHelp[] {
    return [...this.open.values()].map((h) => jsonCopy(h));
  }

  /** What to keep on the phone (see HelpInboxState). */
  get state(): HelpInboxState {
    const replying: PendingHelpReply[] = [];
    for (const { reply, packetId, attempts } of this.replying.values()) {
      if (packetId !== undefined) replying.push({ reply: { ...reply }, packetId, attempts });
    }
    return {
      open: this.all.slice(-KEPT_SAFETY_RECORDS),
      closed: [...this.closed.values()].slice(-KEPT_SAFETY_RECORDS).map((r) => ({ ...r })),
      replying,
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
   * earlier answer here at once, and stops sending the earlier one. Sent again until the radio
   * acks it (see above). Returns the first send, or null for a request not open here.
   */
  answer(sender: number, id: number, answer: HelpAnswer): SendHandle | null {
    const help = this.open.get(appMessageKey({ sender, id }));
    const { client, random, now } = this.ctx;
    if (!help || !client.myNodeNum) return null;
    const reply: HelpReply = {
      type: AppMessageType.HelpReply,
      id: randomUint32(random),
      sender: client.myNodeNum,
      time: unixSeconds(now()),
      subject: sender,
      ackedId: id,
      answer,
    };
    this.stopReplying(help);
    const replying = this.replier(reply, { attempts: 0 });
    // The first copy goes now; it is kept from here on (the change below covers both).
    replying.retrier.start();
    this.replying.set(appMessageKey(help), replying);
    const handle = replying.latest!;
    help.seen = true;
    this.answered(help, responseOf(reply, now()));
    this.emit('answered', { sender, id });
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
   * still open, as they first arrived, and those closed (closed stays closed). One these services
   * heard again, or the hunter answered, before the store answered keeps what is newer from each
   * side (see `merged`). One the asker ended here before the store answered comes back ended.
   * Oldest first, by when each was first heard. Returns the requests taken back.
   */
  restore(state: HelpInboxState): HelpRef[] {
    const me = this.ctx.client.myNodeNum;
    const taken: HelpRef[] = [];
    for (const ref of state.closed) {
      // Closed by the hunter: it stays closed, even if the asker ended it here meanwhile.
      this.endedEarly.delete(appMessageKey(ref));
      if (this.close(ref)) taken.push({ sender: ref.sender, id: ref.id });
    }
    for (const help of state.open) {
      const key = appMessageKey(help);
      if (help.sender === me) continue;
      const endedEarly = this.endedEarly.get(key);
      if (this.closed.has(key)) {
        if (endedEarly === undefined) continue;
        // Ended here before it came back: back as ended (as if heard after), for the hunter to close.
        this.closed.delete(key);
      }
      const live = this.open.get(key);
      const back = live ? merged(jsonCopy(help), live) : jsonCopy(help);
      if (endedEarly !== undefined && back.endedAt === undefined) {
        Object.assign(back, { endedAt: endedEarly, seen: true });
      }
      // Ended (on either side): our answer no longer matters.
      if (back.endedAt !== undefined) this.stopReplying(back);
      this.open.set(key, back);
      taken.push({ sender: help.sender, id: help.id });
    }
    this.endedEarly.clear();
    this.sortOpen();
    let resumed = false;
    for (const kept of state.replying ?? []) {
      const key = appMessageKey({ sender: kept.reply.subject, id: kept.reply.ackedId });
      const help = this.open.get(key);
      // Only to a request still asking, and not when we answered it again here already (newer).
      if (!help || help.endedAt !== undefined || this.replying.has(key)) continue;
      this.resumeReplying(key, kept);
      resumed = true;
    }
    if (taken.length || resumed) this.emit('change', this.all);
    return taken;
  }

  /**
   * Forgets every request heard, open or closed, and stops sending our answers: the hunter left
   * the group they were heard in (a party; core's SafetyKeeper.leaveGroup). With `which`, only the
   * open requests it picks, and our answers to them (closed ones stay closed).
   */
  clear(which?: HeardFilter): void {
    const gone = [...this.open].filter(([, help]) => !which || which(helpHeard(help)));
    const had = gone.length > 0 || (!which && (this.closed.size > 0 || this.replying.size > 0));
    for (const [key] of gone) {
      this.open.delete(key);
      const replying = this.replying.get(key);
      if (replying) stopSending(replying);
      this.replying.delete(key);
    }
    if (!which) {
      this.replying.forEach(stopSending);
      this.replying.clear();
      this.closed.clear();
      this.endedEarly.clear();
    }
    if (had) this.emit('change', this.all);
  }

  dispose(): void {
    this.off();
    this.replying.forEach(stopSending);
    this.replying.clear();
  }

  /**
   * Sends our kept answer again, under its packet id and counting on from its copies, once the
   * radio knows its node number. Sent from another radio it would be someone else's answer: it
   * is dropped instead.
   */
  private resumeReplying(key: string, kept: PendingHelpReply): void {
    const { client } = this.ctx;
    const replying = this.replier(jsonCopy(kept.reply), {
      packetId: kept.packetId,
      attempts: kept.attempts,
    });
    this.replying.set(key, replying);
    const resend = () => {
      replying.offReady = undefined;
      if (this.replying.get(key) !== replying) return;
      if (kept.reply.sender === client.myNodeNum) {
        replying.retrier.start(kept.attempts);
        return;
      }
      this.replying.delete(key);
      this.emit('change', this.all);
    };
    if (client.myNodeNum) resend();
    else replying.offReady = client.once('ready', resend);
  }

  /**
   * What sends `reply` on the must-arrive schedule (not started): every copy is the same packet,
   * so receivers that heard one drop the rest. Done once the radio reports it went out.
   */
  private replier(
    reply: HelpReply,
    kept: Pick<PendingHelpReply, 'attempts'> & Partial<PendingHelpReply>,
  ): Replying {
    const { client } = this.ctx;
    const key = appMessageKey({ sender: reply.subject, id: reply.ackedId });
    const sending: Omit<Replying, 'retrier'> = {
      reply,
      attempts: kept.attempts,
      ...(kept.packetId !== undefined ? { packetId: kept.packetId } : {}),
    };
    const current = () => this.replying.get(key)?.retrier === retrier;
    const retrier: Retrier = new Retrier(this.ctx, this.schedule, {
      send: () => {
        const id = sending.packetId;
        const handle = client.sendAppMessage(reply, id === undefined ? {} : { id });
        sending.packetId = handle.id;
        sending.latest = handle;
        return handle;
      },
      sent: (attempts) => {
        sending.attempts = attempts;
        // Kept with its count of copies (an answer's first copy is kept with the answer).
        if (current()) this.emit('change', this.all);
      },
      settled: (result) => {
        if (result.status === 'failed' || result.status === 'timeout') return;
        retrier.stop();
        // The link went: these services are going, and the next ones send it again.
        if (result.status === 'cancelled' || !current()) return;
        // It went out: done.
        this.replying.delete(key);
        this.emit('change', this.all);
      },
    });
    return Object.assign(sending, { retrier });
  }

  /** Our answer to `ref` no longer matters: stop sending it. */
  private stopReplying(ref: HelpRef): void {
    const key = appMessageKey(ref);
    const replying = this.replying.get(key);
    if (replying) stopSending(replying);
    this.replying.delete(key);
  }

  private add(help: HeardHelp): void {
    const key = appMessageKey(help);
    // Heard again on a new radio link (its de-duplication starts afresh): still one alert.
    if (this.open.has(key) || this.closed.has(key)) return;
    this.open.set(key, help);
    this.emit('change', this.all);
  }

  /** A copy's pin and when its fix was taken (as of the copy's time, else now, less its age). */
  private pinOf(m: HelpRequest): Pick<HeardHelp, 'pin' | 'pinAt'> {
    if (!m.pin) return {};
    const sentAt = m.time ? m.time * SECOND_MS : this.ctx.now();
    return { pin: m.pin, pinAt: sentAt - (m.pinAge ?? 0) * SECOND_MS };
  }

  /**
   * Another copy of a request open here: its pin replaces ours when its fix is fresher. Nothing
   * else changes (still one alert, seen or not). False when the request is not open here.
   */
  private freshenPin(m: HelpRequest): boolean {
    if (m.sender === this.ctx.client.myNodeNum) return false;
    const help = this.open.get(appMessageKey(m));
    if (!help) return false;
    const { pin, pinAt } = this.pinOf(m);
    if (pin && pinAt !== undefined && (!help.pin || pinAt > (help.pinAt ?? 0))) {
      Object.assign(help, { pin, pinAt });
      this.emit('change', this.all);
    }
    return true;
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
    this.stopReplying(ref);
    this.closed.set(key, { sender: ref.sender, id: ref.id });
    this.open.delete(key);
    return true;
  }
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

function stopSending(replying: Replying): void {
  replying.retrier.stop();
  replying.offReady?.();
  replying.offReady = undefined;
}
