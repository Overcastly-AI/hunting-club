/**
 * ZonePresence (docs/SPEC.md "Zone-only messages"): while we are checked in sharing zone only,
 * the club hears which property and zone we are in, never a point.
 *
 * - The phone works out the zone itself from each local fix (`placeAt` of the phone's GPS or its
 *   own radio's, done by the app) and hands it here (`fix`).
 * - A new property or zone is said once it holds: the fixes keep giving it for ZONE_DWELL
 *   (`dwellMs`, 30 s) and at least `dwellFixes` (two) times, whichever is later, so a hunter
 *   walking along a zone line doesn't flap.
 * - The zone is said again every ZONE_KEEPALIVE (`keepAliveMs`, 10 min) after the last thing we
 *   said (a CheckIn or ZonePresence), so others' zone freshness works; a phone that has had no
 *   fix for that long says nothing and others see the zone go stale.
 * - No ack and no Receipt, like a position; receivers keep the latest by time.
 *
 * Coordinates never reach this module: only mesh ids.
 */
import { AppMessageType, randomUint32, type TimerHandle, type Unsubscribe } from '@huntclub/mesh';
import { CORE_CONFIG, type CoreConfig } from './config';
import type { CheckInController } from './checkIn';
import { sameZoneWhere, zoneWhereFields, type ZoneWhere } from './placement';
import type { OpenCheckIn } from './openCheckIn';
import { resolveContext, unixSeconds, type CoreContext, type ResolvedContext } from './context';

export interface ZonePresenceOptions {
  checkIns: CheckInController;
  /**
   * Where the freshest local fix puts us (the app: `placeAt` of its own radio's GPS or the
   * phone's), asked every `fixEveryMs` while sharing zone only; undefined with no fix. Without it,
   * the caller hands fixes in itself (`fix`).
   */
  locate?: () => Promise<ZoneWhere | undefined>;
  config?: Partial<CoreConfig['zonePresence']>;
}

export class ZonePresenceSender {
  private readonly ctx: ResolvedContext;
  private readonly checkIns: CheckInController;
  private readonly config: CoreConfig['zonePresence'];
  private readonly off: Unsubscribe;
  private readonly locate: ZonePresenceOptions['locate'];
  private locateTimer?: TimerHandle;
  /** The CheckIn our keep-alive counts from (a new one restarts it). */
  private checkInId: number | undefined;
  /** A new place the fixes have given, not said yet. */
  private candidate: { where: ZoneWhere; since: number; fixes: number } | null = null;
  private lastFixAt: number | undefined;
  private dwellTimer?: TimerHandle;
  private keepAliveTimer?: TimerHandle;

  constructor(ctx: CoreContext, opts: ZonePresenceOptions) {
    this.ctx = resolveContext(ctx);
    this.checkIns = opts.checkIns;
    this.config = { ...CORE_CONFIG.zonePresence, ...opts.config };
    this.locate = opts.locate;
    this.off = this.checkIns.on('change', (open) => this.follow(open));
    this.follow(this.checkIns.current);
  }

  /** Where the latest local fix puts us (`placeAt`): said once it holds (the dwell rule). */
  fix(where: ZoneWhere): void {
    const open = this.checkIns.current;
    if (!open || this.checkIns.share !== 'zone') return;
    const t = this.ctx.now();
    this.lastFixAt = t;
    if (sameZoneWhere(where, open.where)) {
      this.dropCandidate();
      return;
    }
    if (this.candidate && sameZoneWhere(this.candidate.where, where)) {
      this.candidate.fixes++;
    } else {
      this.dropCandidate();
      this.candidate = { where: zoneWhereFields(where), since: t, fixes: 1 };
      this.dwellTimer = this.ctx.timers.setTimeout(() => {
        this.dwellTimer = undefined;
        this.commit();
      }, this.config.dwellMs);
    }
    this.commit();
  }

  dispose(): void {
    this.off();
    this.stop();
  }

  /** Our check-in changed: a new zone-only CheckIn restarts everything; anything else stops it. */
  private follow(open: OpenCheckIn | null): void {
    if (!open || this.checkIns.share !== 'zone') {
      this.checkInId = undefined;
      this.stop();
      return;
    }
    if (open.messageId === this.checkInId) return;
    // The CheckIn just said where we are (from the freshest fix).
    this.checkInId = open.messageId;
    this.dropCandidate();
    this.lastFixAt = this.ctx.now();
    this.scheduleKeepAlive();
    this.scheduleLocate();
  }

  /** Asks where we are every `fixEveryMs` while sharing zone only (when given `locate`). */
  private scheduleLocate(): void {
    const locate = this.locate;
    if (!locate || this.locateTimer !== undefined) return;
    this.locateTimer = this.ctx.timers.setTimeout(() => {
      this.locateTimer = undefined;
      if (this.checkInId === undefined) return;
      this.scheduleLocate();
      void locate()
        .then((where) => {
          if (where && this.checkInId !== undefined) this.fix(where);
        })
        .catch(() => undefined); // no fix this time
    }, this.config.fixEveryMs);
  }

  /** Says the candidate place once it has held long enough and for enough fixes. */
  private commit(): void {
    const c = this.candidate;
    if (!c || c.fixes < this.config.dwellFixes) return;
    if (this.ctx.now() - c.since < this.config.dwellMs) return;
    this.dropCandidate();
    if (this.send(c.where)) this.checkIns.movedTo(c.where);
  }

  private scheduleKeepAlive(): void {
    if (this.keepAliveTimer !== undefined) this.ctx.timers.clearTimeout(this.keepAliveTimer);
    this.keepAliveTimer = this.ctx.timers.setTimeout(() => {
      this.keepAliveTimer = undefined;
      const open = this.checkIns.current;
      if (!open || this.checkIns.share !== 'zone') return;
      const fresh =
        this.lastFixAt !== undefined && this.ctx.now() - this.lastFixAt <= this.config.keepAliveMs;
      // No fix for that long: say nothing, so others see our zone go stale.
      if (fresh) this.send(open.where ?? {});
      else this.scheduleKeepAlive();
    }, this.config.keepAliveMs);
  }

  /** Sends a ZonePresence (and restarts the keep-alive). False with no radio link. */
  private send(where: ZoneWhere): boolean {
    const { client, random, now } = this.ctx;
    this.scheduleKeepAlive();
    if (!client.myNodeNum || !client.isReady) return false;
    client.sendAppMessage(
      {
        type: AppMessageType.ZonePresence,
        id: randomUint32(random),
        sender: client.myNodeNum,
        time: unixSeconds(now()),
        ...zoneWhereFields(where),
      },
      { wantAck: false },
    );
    return true;
  }

  private dropCandidate(): void {
    this.candidate = null;
    if (this.dwellTimer !== undefined) this.ctx.timers.clearTimeout(this.dwellTimer);
    this.dwellTimer = undefined;
  }

  private stop(): void {
    this.dropCandidate();
    if (this.keepAliveTimer !== undefined) this.ctx.timers.clearTimeout(this.keepAliveTimer);
    this.keepAliveTimer = undefined;
    if (this.locateTimer !== undefined) this.ctx.timers.clearTimeout(this.locateTimer);
    this.locateTimer = undefined;
    this.lastFixAt = undefined;
  }
}
