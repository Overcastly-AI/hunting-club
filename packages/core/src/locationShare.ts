/**
 * Location sharing while checked in (spec: "Location is shared only while checked in").
 *
 * - Check-in turns position sharing on at the radio: the hunt channel gets a non-zero
 *   position_precision (one set_channel, no reboot; PartyService.applyProfile), so the radio
 *   sends its GPS position on its own schedule even with the phone asleep. Check-out turns it
 *   off: with precision 0 on every channel, stock firmware sends no position at all.
 * - While checked in, the phone also shares its own GPS fix (a stock POSITION_APP broadcast on
 *   the hunt channel) whenever the radio has no fresh GPS fix of its own: a radio without GPS,
 *   or one still looking for satellites. Our radio takes that fix as its own position, so it
 *   keeps going out on the radio's schedule too.
 *
 * Coordinates are never logged.
 */
import {
  HUNT_CHANNEL_INDEX,
  Protobufs,
  RECOMMENDED_POSITION_CONFIG,
  type PhonePosition,
  type Unsubscribe,
} from '@huntclub/mesh';
import { SECOND_MS } from './config';
import type { CheckInController } from './checkIn';
import { resolveContext, type CoreContext, type ResolvedContext } from './context';

export interface LocationShareOptions {
  checkIns: CheckInController;
  /** Puts the radio profile for the current sharing state on the radio (PartyService.applyProfile). */
  applyProfile: () => Promise<unknown>;
  /** The phone's current GPS fix, or null (location not allowed, no fix). Must never prompt. */
  phoneFix?: () => Promise<PhonePosition | null>;
  /** How often the phone's fix goes out. Default: the radio's position broadcast interval. */
  intervalMs?: number;
}

/** The radio's position broadcast interval (the hunt profile's), in ms. */
export const LOCATION_SHARE_INTERVAL_MS =
  (RECOMMENDED_POSITION_CONFIG.positionBroadcastSecs ?? 0) * SECOND_MS;

export class LocationShare {
  private readonly ctx: ResolvedContext;
  private readonly opts: LocationShareOptions;
  private readonly intervalMs: number;
  private offs: Unsubscribe[] = [];
  private timer: ReturnType<ResolvedContext['timers']['setTimeout']> | undefined;

  constructor(ctx: CoreContext, opts: LocationShareOptions) {
    this.ctx = resolveContext(ctx);
    this.opts = opts;
    this.intervalMs = opts.intervalMs ?? LOCATION_SHARE_INTERVAL_MS;
  }

  start(): this {
    this.offs.push(
      this.opts.checkIns.on('locationSharing', (on) => this.onSharing(on)),
      // A radio that came back (reboot, reconnect) gets the phone's fix again at once.
      this.ctx.client.on('ready', () => {
        if (this.opts.checkIns.sharingLocation) void this.shareFix();
      }),
    );
    if (this.opts.checkIns.sharingLocation) this.onSharing(true);
    return this;
  }

  dispose(): void {
    this.offs.forEach((off) => off());
    this.offs = [];
    this.stopTimer();
  }

  private onSharing(on: boolean): void {
    void this.opts.applyProfile().catch(() => undefined); // retried at the next connect
    this.stopTimer();
    if (!on) return;
    void this.shareFix();
    this.schedule();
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

  /** Sends the phone's fix, unless the radio has a fresh GPS fix of its own. */
  private async shareFix(): Promise<void> {
    const { client } = this.ctx;
    if (!this.opts.phoneFix || !client.isReady || this.radioHasFreshGps()) return;
    const fix = await this.opts.phoneFix().catch(() => null);
    // Checked out (or the radio went away) while the phone looked for a fix: send nothing.
    if (!fix || !this.opts.checkIns.sharingLocation || !client.isReady) return;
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
