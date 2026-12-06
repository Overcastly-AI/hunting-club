/**
 * Ask for a Hand (docs/SPEC.md "Safety"): pings the party or club with our
 * current location and retries until at least one person acknowledges it
 * with a Receipt. It never stops on its own; only a receipt or `cancel()`
 * ends the retries. This is help from your party, not an emergency call.
 *
 * Others answer "Coming" or "Can't come" (HelpReply); each person's latest answer is kept
 * (helpAnswers.ts) and also counts as having seen it. `cancel()` ends the request whether or not
 * anyone saw it ("I'm OK"), and tells everyone with a HelpEnded so their phones close it too.
 *
 * Retries reuse the message id (receivers de-duplicate and re-send their
 * receipt) under a new packet id, with exponential backoff to protect
 * shared airtime: a retry is skipped while the previous copy is still
 * waiting in the radio queue, and the delay doubles again when the radio
 * reports a duty-cycle or rate limit.
 */
import {
  AppMessageType,
  Emitter,
  Protobufs,
  randomUint32,
  type DeliveryResult,
  type HelpRequest,
  type LatLon,
  type Unsubscribe,
} from '@huntclub/mesh';
import type { CheckInController } from './checkIn';
import {
  randomFraction,
  resolveContext,
  unixSeconds,
  type CoreContext,
  type ResolvedContext,
} from './context';
import { onReceipt } from './receipts';
import { replyTo, responseOf, withLatestAnswer, type HelpResponse } from './helpAnswers';
import { CORE_CONFIG, type CoreConfig } from './config';

export type HelpRetrySchedule = CoreConfig['help'];

/** Delay before retry number `attempt` (1 = first retry), without jitter. */
export function helpRetryDelay(attempt: number, s: HelpRetrySchedule = CORE_CONFIG.help): number {
  return Math.min(s.maxMs, s.initialMs * s.factor ** Math.max(0, attempt - 1));
}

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
  /** Our current location (GPS); spec: current location, not just the stand. */
  getLocation: () => LatLon | undefined;
  /** Adds the check-in mode/stand/area when checked in. */
  checkIns?: CheckInController;
  schedule?: Partial<HelpRetrySchedule>;
}

/** Radio errors that mean "too much airtime": back off harder. */
const AIRTIME_ERRORS: readonly number[] = [
  Protobufs.Mesh.Routing_Error.DUTY_CYCLE_LIMIT,
  Protobufs.Mesh.Routing_Error.RATE_LIMIT_EXCEEDED,
];

export class HelpRequester extends Emitter<{ change: HelpState }> {
  private readonly ctx: ResolvedContext;
  private readonly opts: HelpOptions;
  private readonly schedule: HelpRetrySchedule;
  private state: HelpState | null = null;
  private timer: unknown;
  private lastSend: Promise<DeliveryResult> | undefined;
  private lastSendSettled = true;
  private airtimePenalty = 0;
  private note: string | undefined;
  private readonly offs: Unsubscribe[];
  private offReady: Unsubscribe | undefined;

  constructor(ctx: CoreContext, opts: HelpOptions) {
    super();
    this.ctx = resolveContext(ctx);
    this.opts = opts;
    this.schedule = { ...CORE_CONFIG.help, ...opts.schedule };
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
      this.clearTimer();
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
    this.airtimePenalty = 0;
    this.sendCopy();
    return this.current!;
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
    this.airtimePenalty = 0;
    this.emit('change', this.current!);
    if (this.state.status !== 'sending') return true;
    const { client } = this.ctx;
    if (client.myNodeNum) {
      this.sendCopy();
    } else {
      this.offReady = client.once('ready', () => {
        this.offReady = undefined;
        this.sendCopy();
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
    this.clearTimer();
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
    this.clearTimer();
    this.offReady?.();
    this.offs.forEach((off) => off());
  }

  private sendCopy(): void {
    const s = this.state;
    if (!s || s.status !== 'sending') return;
    // Airtime: don't pile copies into the radio queue.
    if (this.lastSendSettled) {
      const message = this.buildMessage(s.id);
      const handle = this.ctx.client.sendAppMessage(message);
      s.attempts++;
      this.lastSendSettled = false;
      const p = handle.result;
      this.lastSend = p;
      void p.then((r) => {
        if (this.lastSend !== p) return;
        this.lastSendSettled = true;
        if (r.status === 'acked' || r.status === 'sent') this.airtimePenalty = 0;
        if (r.status === 'failed' && AIRTIME_ERRORS.includes(r.code)) {
          // The radio is out of airtime: push the pending retry further out.
          this.airtimePenalty++;
          if (this.timer !== undefined && this.state?.status === 'sending') {
            this.clearTimer();
            this.scheduleNext();
          }
        }
      });
      this.emit('change', this.current!);
    }
    this.scheduleNext();
  }

  private scheduleNext(): void {
    const s = this.state!;
    const base = helpRetryDelay(Math.max(1, s.attempts), this.schedule) * 2 ** this.airtimePenalty;
    const jitter = (randomFraction(this.ctx.random) * 2 - 1) * this.schedule.jitter;
    const delay = Math.round(Math.min(base, this.schedule.maxMs * 2) * (1 + jitter));
    this.timer = this.ctx.timers.setTimeout(() => {
      this.timer = undefined;
      this.sendCopy();
    }, delay);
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
    if (open) {
      msg.mode = open.placement.mode;
      if ('standId' in open.placement && open.placement.standId)
        msg.standId = open.placement.standId;
      if ('areaId' in open.placement && open.placement.areaId) msg.areaId = open.placement.areaId;
    }
    const pin = this.opts.getLocation() ?? open?.placement.pin;
    if (pin) msg.pin = pin;
    if (this.note) msg.note = this.note;
    return msg;
  }

  private clearTimer(): void {
    if (this.timer !== undefined) this.ctx.timers.clearTimeout(this.timer);
    this.timer = undefined;
  }
}
