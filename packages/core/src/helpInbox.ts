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
  appMessageKey,
  randomUint32,
  type AppMessage,
  type CheckOut,
  type HelpAnswer,
  type HelpEnded,
  type HelpReply,
  type HelpRequest,
  type SendHandle,
  type Unsubscribe,
} from '@huntclub/mesh';
import { endedByCheckOut } from './memberCheckIn';
import type { CheckInBoard } from './checkInBoard';
import { CORE_CONFIG, KEPT_SAFETY_RECORDS } from './config';
import { jsonCopy, unixSeconds, type CoreContext } from './context';
import { mergeAnswers, replyTo, responseOf, type HelpRef } from './helpAnswers';
import type { HeardFilter, PartyOfPacket } from './heardIn';
import type { HelpRetrySchedule } from './retry';
import { helpHeard, type HeardHelp, type HelpInboxState } from './heardHelp';
import { HelpBook } from './helpBook';
import { replyRouteOf, type ReplyRoute } from './replyRoute';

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

export class HelpInbox extends HelpBook {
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
    super(ctx, { ...CORE_CONFIG.help, ...schedule });
    const { client } = this.ctx;
    const offs = [
      client.on('appMessage', (e) =>
        this.hear(e.message, partyOf?.(e), replyRouteOf(e, client.myNodeNum)),
      ),
      // A retry of a request: only its pin, when fresher.
      client.on('appMessageRepeat', ({ message }) => {
        if (message.type === AppMessageType.HelpRequest) this.freshenPin(message);
      }),
    ];
    this.off = () => offs.forEach((off) => off());
  }

  private hear(message: AppMessage, party: string | undefined, route: ReplyRoute): void {
    if (message.sender === this.ctx.client.myNodeNum) return;
    switch (message.type) {
      case AppMessageType.HelpRequest:
        return this.hearRequest(message, party, route);
      case AppMessageType.HelpReply:
        return this.hearReply(message);
      case AppMessageType.HelpEnded:
        return this.hearEnded(message);
      case AppMessageType.CheckOut:
        return this.hearCheckOut(message);
    }
  }

  private hearRequest(message: HelpRequest, party: string | undefined, route: ReplyRoute): void {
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
      replyRoute: route,
    });
  }

  private hearReply(message: HelpReply): void {
    // Our own request's answers are the HelpRequester's.
    if (message.subject === this.ctx.client.myNodeNum) return;
    const help = this.open.get(appMessageKey({ sender: message.subject, id: message.ackedId }));
    const reply = help && replyTo(message, help);
    if (help && reply) this.answered(help, responseOf(reply, this.ctx.now()));
  }

  private hearEnded(message: HelpEnded): void {
    const ref = { sender: message.sender, id: message.ackedId };
    const help = this.open.get(appMessageKey(ref));
    if (!help) {
      // Not heard (or closed already): a late copy of the request stays closed. Kept on the
      // phone and not back yet, it comes back ended (`restore`).
      if (this.close(ref)) this.endedEarlyAt(ref, this.ctx.now());
      return;
    }
    if (this.end(help)) this.emit('change', this.all);
  }

  private hearCheckOut(message: CheckOut): void {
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
  }

  /** What to keep on the phone (see HelpInboxState). */
  get state(): HelpInboxState {
    return {
      open: this.all.slice(-KEPT_SAFETY_RECORDS),
      closed: [...this.closed.values()].slice(-KEPT_SAFETY_RECORDS).map((r) => ({ ...r })),
      replying: this.replies.pending,
    };
  }

  /**
   * Answers an open request ("Coming", "Can't come"), or changes the answer: one HelpReply to the
   * whole group it came from (its channel), so the asker and everyone else see it, or to the
   * asker alone when it came to us alone (replyRoute.ts). Ours is the latest, so it replaces our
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
    const handle = this.replies.send(help, reply, help.replyRoute);
    help.seen = true;
    this.answered(help, responseOf(reply, now()));
    this.emit('answered', { sender, id });
    return handle;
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
      if (back.endedAt !== undefined) this.replies.stop(back);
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
      if (!help || help.endedAt !== undefined || this.replies.has(key)) continue;
      this.replies.resume(key, kept);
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
    const had = gone.length > 0 || (!which && (this.closed.size > 0 || this.replies.size > 0));
    for (const [key] of gone) {
      this.open.delete(key);
      this.replies.stopKey(key);
    }
    if (!which) {
      this.replies.stopAll();
      this.closed.clear();
      this.endedEarly.clear();
    }
    if (had) this.emit('change', this.all);
  }

  dispose(): void {
    this.off();
    this.replies.stopAll();
  }
}
