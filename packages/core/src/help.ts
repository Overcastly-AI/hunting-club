/**
 * Ask for a Hand (docs/SPEC.md "Safety"): pings the party or club with our
 * current location and retries until at least one person acknowledges it
 * with a Receipt. It never stops on its own; only a receipt or `cancel()`
 * ends the retries. This is help from your party, not an emergency call.
 *
 * Others answer "Coming" or "Can't come" (HelpReply); each person's latest answer is kept
 * (helpAnswers.ts) and also counts as having seen it. `cancel()` ends the request whether or not
 * anyone saw it ("I'm OK"), and tells everyone with a HelpEnded so their phones close it too.
 * Checking out ends it the same way (docs/SPEC.md: the request ends on HelpEnded or check-out).
 *
 * Under the club's Zone only policy an open request still shares our exact location (the safety
 * override, docs/SPEC.md "Location privacy"): the HelpRequest always carries our pin, and while it
 * is open the radio shares positions (LocationPrivacy.helpOpen) until it ends. Its pin is a fresh
 * fix (getLocation): with none in hand, the first copy waits briefly for one (locate).
 *
 * Retries reuse the message id (receivers de-duplicate and re-send their
 * receipt) under a new packet id, on the shared must-arrive schedule (retry.ts:
 * exponential backoff, no piling copies into the radio queue, harder backoff
 * on a duty-cycle or rate limit).
 */
import {
  AppMessageType,
  Emitter,
  randomUint32,
  type HelpRequest,
  type LatLon,
  type Unsubscribe,
} from '@huntclub/mesh';
import { zoneWhereFields, type CheckInController } from './checkIn';
import { resolveContext, unixSeconds, type CoreContext, type ResolvedContext } from './context';
import { onReceipt } from './receipts';
import { replyTo, responseOf, withLatestAnswer, type HelpResponse } from './helpAnswers';
import { CORE_CONFIG } from './config';
import { Retrier, type HelpRetrySchedule } from './retry';

export type HelpStatus = 'sending' | 'acknowledged' | 'cancelled';

export interface HelpState {
  /** Message id shared by every copy. */
  id: number;
  status: HelpStatus;
  /** Copies sent so far. */
  attempts: number;
  /** Members who sent a Receipt or an answer. */
  acknowledgedBy: number[];
  /** Each member's latest answer ("Coming", "Can't come"), in the order last answered. */
  responses: HelpResponse[];
  startedAt: number;
}

/**
 * An Ask for a Hand not ended yet, as kept on the phone (core's SafetyKeeper) so it carries on
 * after the app is relaunched or the radio links again: still being sent, or seen and answered.
 * `status`, `acknowledgedBy` and `responses` are absent in one kept before they were (still
 * being sent, nobody had seen it).
 */
export interface SavedHelp {
  id: number;
  attempts: number;
  startedAt: number;
  note?: string;
  status?: Exclude<HelpStatus, 'cancelled'>;
  acknowledgedBy?: number[];
  responses?: HelpResponse[];
}

export interface HelpOptions {
  /**
   * Our current location (GPS); spec: current location, not just the stand. Only a fresh fix,
   * never an old one: undefined when there is none.
   */
  getLocation: () => LatLon | undefined;
  /**
   * Looks for a fresh fix now (the phone's GPS), so getLocation has one. With none in hand, the
   * first copy waits for it, at most CORE_CONFIG.helpFixWaitMs; each copy asks again for the next.
   */
  locate?: () => Promise<unknown>;
  /** Adds the check-in mode/stand/zone when checked in. */
  checkIns?: CheckInController;
  schedule?: Partial<HelpRetrySchedule>;
}

export class HelpRequester extends Emitter<{ change: HelpState }> {
  private readonly ctx: ResolvedContext;
  private readonly opts: HelpOptions;
  private readonly retrier: Retrier;
  private state: HelpState | null = null;
  private note: string | undefined;
  private readonly offs: Unsubscribe[];
  private offReady: Unsubscribe | undefined;
  /** Stops waiting for a fix before the first copy. */
  private stopWaiting: (() => void) | undefined;

  constructor(ctx: CoreContext, opts: HelpOptions) {
    super();
    this.ctx = resolveContext(ctx);
    this.opts = opts;
    this.retrier = new Retrier(
      this.ctx,
      { ...CORE_CONFIG.help, ...opts.schedule },
      {
        send: () => this.ctx.client.sendAppMessage(this.buildMessage(this.state!.id)),
        sent: (attempts) => {
          this.state!.attempts = attempts;
          this.emit('change', this.current!);
          // A fresh fix for the next copy.
          void this.opts.locate?.().catch(() => undefined);
        },
      },
    );
    const { client } = this.ctx;
    this.offs = [
      onReceipt(client, (r) => {
        const s = this.state;
        if (!s || r.ackedId !== s.id || s.acknowledgedBy.includes(r.sender)) return;
        this.seenBy(s, r.sender);
        this.emit('change', this.current!);
      }),
      client.on('appMessage', ({ message }) => {
        const s = this.state;
        const reply = s && replyTo(message, { sender: client.myNodeNum, id: s.id });
        if (!s || !reply) return;
        const responses = withLatestAnswer(s.responses, responseOf(reply, this.ctx.now()));
        if (!responses) return;
        s.responses = responses;
        // An answer is someone who saw it, even if their receipt was lost.
        if (!s.acknowledgedBy.includes(reply.sender)) this.seenBy(s, reply.sender);
        this.emit('change', this.current!);
      }),
    ];
    // Checking out ends the request, as "I'm OK" does: a HelpEnded, and exact sharing stops.
    const off = opts.checkIns?.on('change', (open) => {
      if (!open) this.cancel();
    });
    if (off) this.offs.push(off);
  }

  get current(): HelpState | null {
    const s = this.state;
    return (
      s && {
        ...s,
        acknowledgedBy: [...s.acknowledgedBy],
        responses: s.responses.map((r) => ({ ...r })),
      }
    );
  }

  /** `member` saw it: the retries stop. */
  private seenBy(s: HelpState, member: number): void {
    s.acknowledgedBy.push(member);
    if (s.status === 'sending') {
      s.status = 'acknowledged';
      this.retrier.stop();
    }
  }

  /** Sends a HelpRequest and keeps retrying until a Receipt arrives. Idempotent while active. */
  ask(note?: string): HelpState {
    if (this.state?.status === 'sending') return this.current!;
    const { client, random, now } = this.ctx;
    if (!client.myNodeNum) throw new Error('Radio not connected yet');
    this.state = {
      id: randomUint32(random),
      status: 'sending',
      attempts: 0,
      acknowledgedBy: [],
      responses: [],
      startedAt: now(),
    };
    this.note = note;
    this.followOpen();
    this.startSending(0);
    return this.current!;
  }

  /**
   * Sends the first copy (counting on from `attempts`) and retries: at once with a fresh fix in
   * hand, else once locate found one or CORE_CONFIG.helpFixWaitMs passed, whichever is first.
   */
  private startSending(attempts: number): void {
    this.waitNoMore();
    const { locate } = this.opts;
    if (!locate || this.opts.getLocation()) {
      this.retrier.start(attempts);
      return;
    }
    const { timers } = this.ctx;
    let waiting = true;
    const send = () => {
      if (!waiting) return;
      this.waitNoMore();
      this.retrier.start(attempts);
    };
    const timer = timers.setTimeout(send, CORE_CONFIG.helpFixWaitMs);
    this.stopWaiting = () => {
      waiting = false;
      timers.clearTimeout(timer);
    };
    void locate()
      .catch(() => undefined)
      .then(send);
  }

  private waitNoMore(): void {
    this.stopWaiting?.();
    this.stopWaiting = undefined;
  }

  /** The safety override: exact location goes out while our request is open. */
  private followOpen(): void {
    const s = this.state;
    this.opts.checkIns?.privacy.setHelpOpen(s !== null && s.status !== 'cancelled');
  }

  /** The request to keep until it ends (null once ended or never asked). */
  get saved(): SavedHelp | null {
    const s = this.current;
    if (!s || s.status === 'cancelled') return null;
    return {
      id: s.id,
      attempts: s.attempts,
      startedAt: s.startedAt,
      status: s.status,
      acknowledgedBy: s.acknowledgedBy,
      responses: s.responses,
      ...(this.note !== undefined ? { note: this.note } : {}),
    };
  }

  /**
   * Carries on an Ask for a Hand made before the app was relaunched or the radio linked again.
   * One still being sent: same message id (receivers de-duplicate it and receipt it again), sent
   * again as soon as the radio knows its node number, then retried on the usual schedule until
   * someone sees it. One already seen comes back with who saw it and their answers, and is not
   * sent again. Returns false, changing nothing, when these services already have a request.
   */
  resume(saved: SavedHelp): boolean {
    if (this.state) return false;
    this.state = {
      id: saved.id,
      status: saved.status ?? 'sending',
      attempts: saved.attempts,
      acknowledgedBy: [...(saved.acknowledgedBy ?? [])],
      responses: (saved.responses ?? []).map((r) => ({ ...r })),
      startedAt: saved.startedAt,
    };
    this.note = saved.note;
    this.followOpen();
    this.emit('change', this.current!);
    if (this.state.status !== 'sending') return true;
    const { client } = this.ctx;
    const resend = () => this.startSending(saved.attempts);
    if (client.myNodeNum) {
      resend();
    } else {
      this.offReady = client.once('ready', () => {
        this.offReady = undefined;
        resend();
      });
    }
    return true;
  }

  /**
   * Ends the request ("I'm OK"), seen or not: stops retrying and, once a copy went out, tells
   * everyone with one HelpEnded (de-duplicated by its message id) so their phones close it.
   * Receipts and answers still update the state.
   */
  cancel(): void {
    const s = this.state;
    if (!s || s.status === 'cancelled') return;
    s.status = 'cancelled';
    this.followOpen();
    this.waitNoMore();
    this.retrier.stop();
    this.offReady?.();
    this.offReady = undefined;
    const { client, random, now } = this.ctx;
    if (s.attempts > 0 && client.myNodeNum) {
      client.sendAppMessage({
        type: AppMessageType.HelpEnded,
        id: randomUint32(random),
        sender: client.myNodeNum,
        time: unixSeconds(now()),
        ackedId: s.id,
      });
    }
    this.emit('change', this.current!);
  }

  dispose(): void {
    this.waitNoMore();
    this.retrier.stop();
    this.offReady?.();
    this.offs.forEach((off) => off());
  }

  private buildMessage(id: number): HelpRequest {
    const { client, now } = this.ctx;
    const msg: HelpRequest = {
      type: AppMessageType.HelpRequest,
      id,
      sender: client.myNodeNum,
      time: unixSeconds(now()),
    };
    const open = this.opts.checkIns?.current;
    if (open && this.opts.checkIns?.share === 'zone') {
      // Sharing zone only: the zone our club knows, beside the exact pin (the override).
      msg.mode = open.placement.mode;
      Object.assign(msg, zoneWhereFields(open.where));
    } else if (open) {
      msg.mode = open.placement.mode;
      if ('standId' in open.placement && open.placement.standId)
        msg.standId = open.placement.standId;
      if ('zoneId' in open.placement && open.placement.zoneId) msg.zoneId = open.placement.zoneId;
    }
    const pin = this.opts.getLocation() ?? open?.placement.pin;
    if (pin) msg.pin = pin;
    if (this.note) msg.note = this.note;
    return msg;
  }
}
