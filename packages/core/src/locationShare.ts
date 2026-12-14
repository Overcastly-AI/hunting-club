/**
 * Location sharing while checked in (spec: "Location is shared only while checked in").
 *
 * - Check-in turns position sharing on at the radio: the hunt channel gets a non-zero
 *   position_precision (one set_channel, no reboot; PartyService.applyProfile), so the radio
 *   sends its GPS position on its own schedule even with the phone asleep. Check-out turns it
 *   off: with precision 0 on every channel, stock firmware sends no position at all.
 * - Desired state: the radio is brought to what is wanted now, never to what was wanted when a
 *   write was started. One write at a time; a change meanwhile is written after it. A check-in
 *   that shares zone only checks the radio too (precision 0 on every channel). A sharing write
 *   the radio failed is tried again while it stays connected (CORE_CONFIG.sharingRetry), and at
 *   every connect, but only while all it takes is a lone set_channel: never a write that reboots
 *   the radio (that is the connect check's, RadioServices, with its own limit), so no reboot loop.
 * - While checked in, the phone also shares its own GPS fix (a stock POSITION_APP broadcast on
 *   the hunt channel) whenever the radio has no fresh GPS fix of its own: a radio without GPS,
 *   or one still looking for satellites. Our radio takes that fix as its own position, so it
 *   keeps going out on the radio's schedule too. Only a fresh fix goes (the position freshness
 *   rule, isFreshAt): a phone hands over its last cached fix however old, and an old spot sent
 *   now would read as where the hunter is.
 * - Forgetting the radio while it shares (release): sharing comes off it first, so a radio left
 *   behind never goes on broadcasting where it is.
 *
 * Coordinates are never logged.
 */
import {
  HUNT_CHANNEL_INDEX,
  Protobufs,
  RECOMMENDED_POSITION_CONFIG,
  type PhonePosition,
  type ProvisioningWrite,
  type Unsubscribe,
} from '@huntclub/mesh';
import { isFreshAt } from '@huntclub/shared';
import { CORE_CONFIG, SECOND_MS, type RetrySchedule } from './config';
import type { CheckInController } from './checkIn';
import { resolveContext, type CoreContext, type ResolvedContext } from './context';
import type { ApplyProfileOptions } from './partyTypes';
import { helpRetryDelay } from './retry';

export interface LocationShareOptions {
  checkIns: CheckInController;
  /** Puts the radio profile for the current sharing state on the radio (PartyService.applyProfile). */
  applyProfile: (opts?: ApplyProfileOptions) => Promise<unknown>;
  /** What applyProfile would write now (PartyService.profileWrite). */
  profileWrite: (opts?: ApplyProfileOptions) => ProvisioningWrite;
  /** Retries of a failed sharing write. Default CORE_CONFIG.sharingRetry. */
  retry?: Partial<RetrySchedule>;
  /** The phone's current GPS fix, or null (location not allowed, no fix). Must never prompt. */
  phoneFix?: () => Promise<PhonePosition | null>;
  /** How often the phone's fix goes out. Default: the radio's position broadcast interval. */
  intervalMs?: number;
}

/** The radio's position broadcast interval (the hunt profile's), in ms. */
export const LOCATION_SHARE_INTERVAL_MS =
  (RECOMMENDED_POSITION_CONFIG.positionBroadcastSecs ?? 0) * SECOND_MS;

type Timer = ReturnType<ResolvedContext['timers']['setTimeout']>;

export class LocationShare {
  private readonly ctx: ResolvedContext;
  private readonly opts: LocationShareOptions;
  private readonly intervalMs: number;
  private readonly retry: RetrySchedule;
  private offs: Unsubscribe[] = [];
  private timer?: Timer;
  /** A sharing write is running (one at a time). */
  private writing = false;
  /** What is wanted changed while it ran: write again after it. */
  private writeAgain = false;
  /** The next try of a failed sharing write, and how many failed in a row. */
  private retryTimer?: Timer;
  private failures = 0;
  private disposed = false;
  /** Sharing is coming off the radio for good (release): nothing of ours turns it back on. */
  private released = false;

  constructor(ctx: CoreContext, opts: LocationShareOptions) {
    this.ctx = resolveContext(ctx);
    this.opts = opts;
    this.intervalMs = opts.intervalMs ?? LOCATION_SHARE_INTERVAL_MS;
    this.retry = { ...CORE_CONFIG.sharingRetry, ...opts.retry };
  }

  start(): this {
    const { checkIns } = this.opts;
    let checkedIn = checkIns.current !== null;
    this.offs.push(
      checkIns.on('locationSharing', (on) => this.onSharing(on)),
      checkIns.on('change', (open) => {
        // A check-in that shares zone only changes no sharing, but the radio is checked too.
        if (open && !checkedIn) this.syncRadio();
        checkedIn = open !== null;
      }),
      // A radio that came back (reboot, reconnect) gets the phone's fix again at once, and a
      // sharing write it missed.
      this.ctx.client.on('ready', () => {
        this.failures = 0;
        if (this.opts.profileWrite() === 'precision') this.syncRadio();
        if (checkIns.sharingLocation) void this.shareFix();
      }),
    );
    if (checkIns.sharingLocation) this.onSharing(true);
    return this;
  }

  dispose(): void {
    this.disposed = true;
    this.offs.forEach((off) => off());
    this.offs = [];
    this.stopTimer();
    this.stopRetry();
  }

  private onSharing(on: boolean): void {
    this.failures = 0;
    this.syncRadio();
    this.stopTimer();
    if (!on || this.released) return;
    void this.shareFix();
    this.schedule();
  }

  /**
   * The radio is about to be forgotten: takes position sharing off it (precision 0 on every
   * channel, whatever the check-in says) and waits until the radio has it. Meanwhile no sharing
   * write or fix of ours goes to it. Resolves false, and sharing carries on as before, when the
   * radio is not ready or did not take the write: it may still be sharing.
   */
  async release(): Promise<boolean> {
    if (this.disposed || !this.ctx.client.isReady) return false;
    // Nothing shares on the radio now: nothing to write.
    if (this.opts.profileWrite({ sharingLocation: false }) === 'none') return true;
    this.released = true;
    this.stopTimer();
    this.stopRetry();
    const off = await this.opts.applyProfile({ sharingLocation: false }).then(
      () => true,
      () => false,
    );
    if (!off && !this.disposed) {
      this.released = false;
      this.onSharing(this.opts.checkIns.sharingLocation);
    }
    return off;
  }

  /** Brings the radio to what is wanted now: one write at a time, the latest wins. */
  private syncRadio(): void {
    this.stopRetry();
    if (this.released) return;
    if (this.writing) {
      this.writeAgain = true;
      return;
    }
    this.writing = true;
    void this.write();
  }

  private async write(): Promise<void> {
    let failed: boolean;
    do {
      this.writeAgain = false;
      failed = await this.opts.applyProfile().then(
        () => false,
        () => true,
      );
    } while (this.writeAgain && !this.disposed && !this.released);
    this.writing = false;
    if (this.disposed) return;
    if (!failed) {
      this.failures = 0;
      return;
    }
    this.retryLater();
  }

  /**
   * The radio failed the write: tried again while it stays connected, as long as all it takes is
   * a lone set_channel (no reboot). Otherwise the next connect's check does it.
   */
  private retryLater(): void {
    const { client, timers } = this.ctx;
    if (this.released || !client.isReady || this.opts.profileWrite() !== 'precision') return;
    this.failures++;
    this.retryTimer = timers.setTimeout(
      () => {
        this.retryTimer = undefined;
        if (this.ctx.client.isReady) this.syncRadio();
      },
      helpRetryDelay(this.failures, this.retry),
    );
  }

  private stopRetry(): void {
    if (this.retryTimer !== undefined) this.ctx.timers.clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
  }

  private schedule(): void {
    this.timer = this.ctx.timers.setTimeout(() => {
      this.timer = undefined;
      if (!this.opts.checkIns.sharingLocation) return;
      void this.shareFix();
      this.schedule();
    }, this.intervalMs);
  }

  private stopTimer(): void {
    if (this.timer !== undefined) this.ctx.timers.clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Sends the phone's fresh fix, unless the radio has a fresh GPS fix of its own. */
  private async shareFix(): Promise<void> {
    const { client, now } = this.ctx;
    if (!this.opts.phoneFix || !client.isReady || this.radioHasFreshGps()) return;
    const fix = await this.opts.phoneFix().catch(() => null);
    // An old cached fix is never shared as live.
    if (!fix || !isFreshAt(fix.time, now())) return;
    // Checked out (or the radio went away, or is being forgotten) while the phone looked for a
    // fix: send nothing.
    if (!this.opts.checkIns.sharingLocation || !client.isReady || this.released) return;
    client.sendPosition(fix, { channel: HUNT_CHANNEL_INDEX });
  }

  /** Our radio sent a position from its own GPS within two intervals. */
  private radioHasFreshGps(): boolean {
    const { client, now } = this.ctx;
    const mine = client.nodes.get(client.myNodeNum);
    return (
      mine?.position?.locationSource === Protobufs.Mesh.Position_LocSource.LOC_INTERNAL &&
      mine.positionAt !== undefined &&
      now() - mine.positionAt < 2 * this.intervalMs
    );
  }
}
