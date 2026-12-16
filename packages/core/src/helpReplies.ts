/**
 * Our answers to other hunters' Ask for a Hand, still being sent (HelpInbox, helpInbox.ts). Each
 * must arrive: it is sent again on the must-arrive schedule (retry.ts) until the radio reports it
 * went out (its ack), under the same packet id, so a phone that heard an earlier copy drops the
 * repeat. One not acked yet is kept (PendingHelpReply) and sent again after a relaunch or a new
 * radio link.
 */
import { appMessageKey, type HelpReply, type SendHandle, type Unsubscribe } from '@huntclub/mesh';
import { jsonCopy, type ResolvedContext } from './context';
import type { HelpRef } from './helpAnswers';
import type { ReplyRoute } from './replyRoute';
import { Retrier, type HelpRetrySchedule } from './retry';

/** Our answer to a request, still being sent until the radio acks it. */
export interface PendingHelpReply {
  reply: HelpReply;
  /** The packet id every copy goes out under. */
  packetId: number;
  /** Copies sent so far. */
  attempts: number;
  /** Where it goes (the request's channel, or the asker alone); absent: channel 0, everyone. */
  route?: ReplyRoute;
}

/** An answer being sent: what is kept, and what sends it. */
interface Replying {
  reply: HelpReply;
  route?: ReplyRoute;
  /** Set by the first copy, then every copy reuses it. */
  packetId?: number;
  attempts: number;
  retrier: Retrier;
  /** Waiting for the radio before sending a kept answer again. */
  offReady?: Unsubscribe;
  /** The latest copy sent. */
  latest?: SendHandle;
}

/** The answers being sent, by request (appMessageKey of the request). */
export class HelpReplies {
  private readonly replying = new Map<string, Replying>();

  /** `changed` runs when what `pending` returns changed (another copy, or one got out). */
  constructor(
    private readonly ctx: ResolvedContext,
    private readonly schedule: HelpRetrySchedule,
    private readonly changed: () => void,
  ) {}

  /** How many answers are being sent. */
  get size(): number {
    return this.replying.size;
  }

  /** Whether an answer to request `key` is being sent. */
  has(key: string): boolean {
    return this.replying.has(key);
  }

  /** The answers to keep on the phone: those whose first copy went. */
  get pending(): PendingHelpReply[] {
    const replying: PendingHelpReply[] = [];
    for (const { reply, packetId, attempts, route } of this.replying.values()) {
      if (packetId === undefined) continue;
      replying.push({ reply: { ...reply }, packetId, attempts, ...(route ? { route } : {}) });
    }
    return replying;
  }

  /**
   * Starts sending `reply` to request `ref` on `route`, in place of an earlier answer to it.
   * Returns the first copy's send.
   */
  send(ref: HelpRef, reply: HelpReply, route?: ReplyRoute): SendHandle {
    this.stop(ref);
    const replying = this.replier(reply, { attempts: 0, ...(route ? { route } : {}) });
    // The first copy goes now; it is kept from here on.
    replying.retrier.start();
    this.replying.set(appMessageKey(ref), replying);
    return replying.latest!;
  }

  /**
   * Sends our kept answer again, under its packet id and counting on from its copies, once the
   * radio knows its node number. Sent from another radio it would be someone else's answer: it
   * is dropped instead.
   */
  resume(key: string, kept: PendingHelpReply): void {
    const { client } = this.ctx;
    const replying = this.replier(jsonCopy(kept.reply), {
      packetId: kept.packetId,
      attempts: kept.attempts,
      ...(kept.route ? { route: kept.route } : {}),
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
      this.changed();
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
      ...(kept.route ? { route: kept.route } : {}),
    };
    const current = () => this.replying.get(key)?.retrier === retrier;
    const retrier: Retrier = new Retrier(this.ctx, this.schedule, {
      send: () => {
        const id = sending.packetId;
        const handle = client.sendAppMessage(reply, {
          ...sending.route,
          ...(id === undefined ? {} : { id }),
        });
        sending.packetId = handle.id;
        sending.latest = handle;
        return handle;
      },
      sent: (attempts) => {
        sending.attempts = attempts;
        // Kept with its count of copies (an answer's first copy is kept with the answer).
        if (current()) this.changed();
      },
      settled: (result) => {
        if (result.status === 'failed' || result.status === 'timeout') return;
        retrier.stop();
        // The link went: these services are going, and the next ones send it again.
        if (result.status === 'cancelled' || !current()) return;
        // It went out: done.
        this.replying.delete(key);
        this.changed();
      },
    });
    return Object.assign(sending, { retrier });
  }

  /** Our answer to `ref` no longer matters: stop sending it. */
  stop(ref: HelpRef): void {
    this.stopKey(appMessageKey(ref));
  }

  /** Stops sending the answer to request `key`. */
  stopKey(key: string): void {
    const replying = this.replying.get(key);
    if (replying) stopSending(replying);
    this.replying.delete(key);
  }

  /** Stops sending every answer. */
  stopAll(): void {
    this.replying.forEach(stopSending);
    this.replying.clear();
  }
}

function stopSending(replying: Replying): void {
  replying.retrier.stop();
  replying.offReady?.();
  replying.offReady = undefined;
}
