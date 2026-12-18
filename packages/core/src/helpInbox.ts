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
import { CORE_CONFIG } from './config';
import { resolveContext, unixSeconds, type CoreContext, type ResolvedContext } from './context';
import { replyTo, responseOf, type HelpRef } from './helpAnswers';
import type { HeardFilter, PartyOfPacket } from './heardIn';
import type { HelpRetrySchedule } from './retry';
import type { HeardHelp, HelpInboxEvents, HelpInboxState } from './heardHelp';
import { HelpBook } from './helpBook';
import { HelpReplies } from './helpReplies';
import { replyRouteOf, type ReplyRoute } from './replyRoute';

export class HelpInbox extends Emitter<HelpInboxEvents> {
  private readonly ctx: ResolvedContext;
  /** Our latest answer to each request, still being sent until the radio acks it. */
  private readonly replies: HelpReplies;
  /** The requests heard, open and closed. */
  private readonly book: HelpBook;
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
    const changed = () => this.emit('change', this.all);
    this.replies = new HelpReplies(this.ctx, { ...CORE_CONFIG.help, ...schedule }, changed);
    this.book = new HelpBook({
      now: this.ctx.now,
      myNodeNum: () => this.ctx.client.myNodeNum,
      replies: this.replies,
      changed,
    });
    const { client } = this.ctx;
    const offs = [
      client.on('appMessage', (e) =>
        this.hear(e.message, partyOf?.(e), replyRouteOf(e, client.myNodeNum)),
      ),
      // A retry of a request: only its pin, when fresher.
      client.on('appMessageRepeat', ({ message }) => {
        if (message.type === AppMessageType.HelpRequest) this.book.freshenPin(message);
      }),
    ];
    this.off = () => offs.forEach((off) => off());
  }

  /** Requests not closed yet, oldest first. */
  get all(): HeardHelp[] {
    return this.book.all;
  }

  /** The hunter answered the alert or put it away: it stays open, but is not alerted again. */
  markSeen(sender: number, id: number): void {
    this.book.markSeen({ sender, id });
  }

  /** The hunter closed it: it leaves the list, and is not brought back or alerted again. */
  dismiss(sender: number, id: number): void {
    this.book.dismiss({ sender, id });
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
    if (this.book.freshenPin(message)) return;
    const checkIn = this.board.get(message.sender);
    this.book.add({
      id: message.id,
      sender: message.sender,
      heardAt: this.ctx.now(),
      ...(message.time !== undefined ? { sentAt: message.time } : {}),
      ...this.book.pinOf(message),
      ...(message.note ? { note: message.note } : {}),
      ...(checkIn ? { checkIn: { ...checkIn } } : {}),
      ...(party !== undefined ? { party } : {}),
      replyRoute: route,
    });
  }

  private hearReply(message: HelpReply): void {
    // Our own request's answers are the HelpRequester's.
    if (message.subject === this.ctx.client.myNodeNum) return;
    const help = this.book.get({ sender: message.subject, id: message.ackedId });
    const reply = help && replyTo(message, help);
    if (help && reply) this.book.answered(help, responseOf(reply, this.ctx.now()));
  }

  private hearEnded(message: HelpEnded): void {
    this.book.endedByAsker({ sender: message.sender, id: message.ackedId });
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
    for (const help of this.book.openRequests()) {
      if (help.sender !== message.sender) continue;
      if (!endedByCheckOut(out, help.checkIn?.checkInId, help.sentAt)) continue;
      if (this.book.end(help)) ended = true;
    }
    if (ended) this.emit('change', this.all);
  }

  /** What to keep on the phone (see HelpInboxState). */
  get state(): HelpInboxState {
    return this.book.state;
  }

  /**
   * Answers an open request ("Coming", "Can't come"), or changes the answer: one HelpReply to the
   * whole group it came from (its channel), so the asker and everyone else see it, or to the
   * asker alone when it came to us alone (replyRoute.ts). Ours is the latest, so it replaces our
   * earlier answer here at once, and stops sending the earlier one. Sent again until the radio
   * acks it (see above). Returns the first send, or null for a request not open here.
   */
  answer(sender: number, id: number, answer: HelpAnswer): SendHandle | null {
    const help = this.book.get({ sender, id });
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
    this.book.answered(help, responseOf(reply, now()));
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
    return this.book.restore(state);
  }

  /**
   * Forgets every request heard, open or closed, and stops sending our answers: the hunter left
   * the group they were heard in (a party; core's SafetyKeeper.leaveGroup). With `which`, only the
   * open requests it picks, and our answers to them (closed ones stay closed).
   */
  clear(which?: HeardFilter): void {
    this.book.clear(which);
  }

  dispose(): void {
    this.off();
    this.replies.stopAll();
  }
}
