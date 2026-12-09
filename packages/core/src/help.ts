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
 * is open the radio shares positions (LocationPrivacy.helpOpen) until it ends.
 *
 * It never waits to send: the first copy goes at once with the freshest position we have, even an
 * old one, with its age (`pinAge`); each copy asks for a fresh fix (locate), so later copies carry
 * it and receivers keep the freshest pin (HelpInbox).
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
import { CORE_CONFIG, SECOND_MS } from './config';
import { Retrier, type HelpRetrySchedule } from './retry';

export type HelpStatus = 'sending' | 'acknowledged' | 'cancelled';

/**
 * Why our Ask for a Hand ended, when it was not the hunter's own "I'm OK" or a check-out:
 * 'leftParty', the hunter left the free party it pinged (core's SafetyKeeper.leaveGroup), so
 * nobody would hear it any more.
 */
export type HelpEndReason = 'leftParty';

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
  /** Set when it ended for a reason other than "I'm OK" or a check-out (HelpEndReason). */
  endedBy?: HelpEndReason;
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
   * Our current location (GPS); spec: current location, not just the stand. The freshest we
   * have, even an old one, with when its fix was taken (`at`, ms) when known.
   */
  getLocation: () => (LatLon & { at?: number }) | undefined;
  /** Looks for a fresh fix (the phone's GPS) for getLocation; never waited for. */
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
  /** Whether a copy of this request carried a GPS fix (not only a check-in's pin). */
  private fixSent = false;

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
          this.refreshLocation();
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
      this.sendLateFix();
    }
  }

  /**
   * Sends a HelpRequest and keeps retrying until a Receipt arrives. Idempotent while active.
   * Never throws for want of a radio: before the radio knows its node number (just relaunched,
   * radio off or out of range) the request is kept at once (`saved`, 'change') and its first
   * copy goes as soon as the radio is ready, as a resumed one does.
   */
  ask(note?: string): HelpState {
    if (this.state?.status === 'sending') return this.current!;
    const { random, now } = this.ctx;
    this.offReady?.();
    this.offReady = undefined;
    this.state = {
      id: randomUint32(random),
      status: 'sending',
      attempts: 0,
      acknowledgedBy: [],
      responses: [],
      startedAt: now(),
    };
    this.note = note;
    this.fixSent = false;
    this.followOpen();
    // A fresh fix for the copies after the first (never waited for).
    this.refreshLocation();
    this.emit('change', this.current!);
    this.sendWhenReady(0);
    return this.current!;
  }

  /** Starts the copies now, or once the radio is ready when it has no node number yet. */
  private sendWhenReady(attempts: number): void {
    const { client } = this.ctx;
    const send = () => this.retrier.start(attempts);
    if (client.myNodeNum) {
      send();
    } else {
      this.offReady = client.once('ready', () => {
        this.offReady = undefined;
        send();
      });
    }
  }

  /** Asks for a fresh fix for the next copy (never waited for). */
  private refreshLocation(): void {
    void this.opts
      .locate?.()
      .then(() => this.sendLateFix())
      .catch(() => undefined);
  }

  /**
   * Seen before any copy carried where we are (no fix yet when it went), and a fix has come in
   * since: one more copy, same message id, so those coming know where to go (receivers take its
   * pin quietly: HelpInbox). While still sending, the next retry carries it instead.
   */
  private sendLateFix(): void {
    const s = this.state;
    const { client } = this.ctx;
    if (s?.status !== 'acknowledged' || this.fixSent || s.attempts === 0) return;
    if (!client.myNodeNum || !this.opts.getLocation()) return;
    try {
      client.sendAppMessage(this.buildMessage(s.id));
    } catch {
      // The link dropped mid-write: never a throw in a receipt's handler; the next fix tries again.
      this.fixSent = false;
      return;
    }
    s.attempts++;
    this.emit('change', this.current!);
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
    this.fixSent = false;
    this.followOpen();
    this.emit('change', this.current!);
    if (this.state.status !== 'sending') return true;
    this.sendWhenReady(saved.attempts);
    return true;
  }

  /**
   * Ends the request ("I'm OK"), seen or not: stops retrying and, once a copy went out, tells
   * everyone with one HelpEnded (de-duplicated by its message id) so their phones close it.
   * Receipts and answers still update the state. `reason`, when it ended for something other
   * than "I'm OK" or a check-out, is kept on the state (`endedBy`) for the hunter's note.
   */
  cancel(reason?: HelpEndReason): void {
    const s = this.state;
    if (!s || s.status === 'cancelled') return;
    s.status = 'cancelled';
    if (reason) s.endedBy = reason;
    this.followOpen();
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
    const fix = this.opts.getLocation();
    const pin = fix ?? open?.placement.pin;
    if (pin) msg.pin = { lat: pin.lat, lon: pin.lon };
    if (fix) this.fixSent = true;
    // How old the fix is, so receivers keep the freshest copy's pin and can say its age.
    const age = fix?.at === undefined ? 0 : Math.round((now() - fix.at) / SECOND_MS);
    if (age > 0) msg.pinAge = age;
    if (this.note) msg.note = this.note;
    return msg;
  }
}
