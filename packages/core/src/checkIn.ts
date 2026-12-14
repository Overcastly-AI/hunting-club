/**
 * Check-in (docs/SPEC.md "Ways to hunt").
 *
 * - CheckInController: our own check-in. One open check-in at a time; the
 *   mode can change without checking out; each check-in or mode change sends
 *   a CheckIn app message, check-out sends CheckOut. Location is shared only
 *   while checked in, or while our Ask for a Hand is open (`sharingLocation`). A club place
 *   that gets a new mesh id (renumber) is announced again under it.
 * - Location privacy: what the check-in shares (openCheckIn.ts).
 * - CheckInBoard (checkInBoard.ts): everyone else's open check-ins.
 *
 * Stands are optional: At a spot and On the move work without a stand list.
 */
import {
  AppMessageType,
  Emitter,
  randomUint32,
  type SendHandle,
  type Unsubscribe,
} from '@huntclub/mesh';
import { DEFAULT_LOCATION_POLICY, sendsPosition, type LocationPolicy } from '@huntclub/shared';
import {
  RADIO_NOT_CONNECTED,
  resolveContext,
  unixSeconds,
  type CoreContext,
  type ResolvedContext,
} from './context';
import { CORE_CONFIG, MINUTE_MS } from './config';
import { LocationPrivacy } from './privacy';
import { endedByCheckOut, type OwnCheckOut } from './memberCheckIn';
import {
  CLUB_ONLY_MODES,
  placementProblem,
  zoneWhereFields,
  type MeshIdRenumbering,
  type Placement,
  type ZoneWhere,
} from './placement';
import { renumberedPlacement } from './placementRenumber';
import {
  CheckInError,
  type CheckInEvents,
  type CheckInOptions,
  type OpenCheckIn,
} from './openCheckIn';
import { checkInMessage, sharedFields, sharingFor } from './checkInSharing';

export class CheckInController extends Emitter<CheckInEvents> {
  private readonly ctx: ResolvedContext;
  private readonly clubModes: boolean;
  /** The policy, Show my exact location and Ask for a Hand this check-in follows. */
  readonly privacy: LocationPrivacy;
  private readonly zoneOf: CheckInOptions['zoneOf'];
  private open: OpenCheckIn | null = null;
  /** Waiting for the radio to announce a renumbered check-in (renumber). */
  private offReady: Unsubscribe | undefined;
  private readonly offPrivacy: Unsubscribe;
  /** What `locationSharing` said last. */
  private sharing = false;
  /** Our latest CheckOut (endedHere): sent this run, or kept from before a relaunch. */
  private lastOut: OwnCheckOut | undefined;

  constructor(ctx: CoreContext, opts: CheckInOptions = {}) {
    super();
    this.ctx = resolveContext(ctx);
    this.clubModes = opts.clubModes ?? false;
    this.privacy = opts.privacy ?? new LocationPrivacy();
    this.zoneOf = opts.zoneOf;
    this.offPrivacy = this.privacy.on('change', () => this.followPrivacy());
  }

  get current(): OpenCheckIn | null {
    return this.open;
  }

  /**
   * Whether something about our check-in `checkInId`, sent at `time` (Unix seconds), is about one
   * we have checked out of since (endedByCheckOut, the rule the board uses for others): a late
   * OverdueAlert about us like that is history, never about the check-in open now.
   */
  endedHere(checkInId: number | undefined, time: number | undefined): boolean {
    return this.lastOut !== undefined && endedByCheckOut(this.lastOut, checkInId, time);
  }

  /** Our latest CheckOut, to keep on the phone (core's SafetyKeeper), if we checked out. */
  get lastCheckOut(): OwnCheckOut | undefined {
    return this.lastOut && { ...this.lastOut };
  }

  /**
   * Takes back our latest CheckOut from before the app was relaunched or the radio linked again
   * (core's SafetyKeeper), so a late OverdueAlert about the check-in it ended is still history
   * (endedHere). One sent since is newer and is kept.
   */
  restoreCheckOut(out: OwnCheckOut): void {
    this.lastOut ??= { ...out };
  }

  /** What our check-in shares (exact, or zone only), or null when not checked in. */
  get share(): LocationPolicy | null {
    return this.open ? (this.open.share ?? DEFAULT_LOCATION_POLICY) : null;
  }

  /**
   * Our position goes out (the radio's on the hunt channel, the phone's own fix): while checked in
   * and sharing exact, and while our Ask for a Hand is open, checked in or not (it shares our
   * exact location until it ends).
   */
  get sharingLocation(): boolean {
    const share = this.share;
    return share === null ? this.privacy.helpOpen : sendsPosition(share, this.privacy.helpOpen);
  }

  /**
   * The club went back to Exact while this check-in shares zone only: it keeps sharing zone only
   * until the next check-in (POLICY_WIDENED_NOTICE).
   */
  get policyWaiting(): boolean {
    return this.open?.policy === 'zone' && this.privacy.policy !== 'zone';
  }

  /**
   * Sharing zone only, the phone found us in another property or zone (ZonePresenceSender, after
   * the dwell rule): what "Your club sees" says from now on. Sends nothing itself.
   */
  movedTo(where: ZoneWhere): void {
    if (!this.open || this.share !== 'zone') return;
    this.open = { ...this.open, where: zoneWhereFields(where) };
    this.emit('change', this.open);
  }

  /**
   * Checks in, or switches mode if already checked in (no check-out in
   * between). Sends a CheckIn message and returns its send handle.
   */
  checkIn(placement: Placement): SendHandle {
    this.validate(placement);
    return this.send(placement, undefined);
  }

  /**
   * "Still out? Extend": keeps the check-in and mode, and tells the party we
   * expect to be out `minutes` longer, so no one raises an overdue alert
   * before then.
   */
  extend(minutes: number = CORE_CONFIG.overdue.extendMinutes): SendHandle {
    if (!this.open) throw new CheckInError('Not checked in');
    return this.send(this.open.placement, this.ctx.now() + minutes * MINUTE_MS);
  }

  /**
   * Our open check-in names a stand or zone whose mesh id changed: sends a fresh CheckIn under
   * the new id (same mode, check-in time and extension), so the club hears the place it is now.
   * Returns null, sending nothing, when not checked in, or checked in at no place that changed.
   *
   * With no radio link yet (a club sync that lands before the radio is ready, or with the radio
   * out of range) the check-in names the new id at once and is announced under it when the radio
   * is ready: a club reload never throws for want of a radio (it runs while the app draws).
   */
  renumber(ids: MeshIdRenumbering): SendHandle | null {
    const open = this.open;
    if (!open) return null;
    const placement = renumberedPlacement(open.placement, ids);
    if (!placement) return null;
    if (!this.ctx.client.myNodeNum) {
      this.open = { ...open, placement };
      this.emit('change', this.open);
      this.announceWhenReady();
      return null;
    }
    return this.send(placement, open.until);
  }

  /** Sends our open check-in again (as it is then) once the radio is ready. */
  private announceWhenReady(): void {
    if (this.offReady) return;
    this.offReady = this.ctx.client.once('ready', () => {
      this.offReady = undefined;
      const open = this.open;
      if (open && this.ctx.client.myNodeNum) this.send(open.placement, open.until);
    });
  }

  /** Stops waiting for the radio and following the privacy settings (these services are going). */
  dispose(): void {
    this.stopWaiting();
    this.offPrivacy();
  }

  /**
   * The policy, Show my exact location or an Ask for a Hand changed: what our open check-in
   * shares follows at once (a fresh CheckIn when it changed: one that now says zone makes every
   * phone drop our dot), and position sharing switches with it.
   */
  private followPrivacy(): void {
    const open = this.open;
    if (open) {
      const { policy, share } = sharingFor(open, this.privacy);
      if (share !== this.share) {
        if (this.ctx.client.myNodeNum) {
          this.send(open.placement, open.until);
        } else {
          this.open = {
            ...open,
            ...sharedFields(open.placement, { policy, share }, open, this.zoneOf),
          };
          this.emit('change', this.open);
          this.announceWhenReady();
        }
      } else if (policy !== (open.policy ?? DEFAULT_LOCATION_POLICY)) {
        this.open = { ...open, policy };
        this.emit('change', this.open);
      }
    }
    this.syncSharing();
  }

  /** Says `locationSharing` when it changed. */
  private syncSharing(): void {
    const now = this.sharingLocation;
    if (now === this.sharing) return;
    this.sharing = now;
    this.emit('locationSharing', now);
  }

  private stopWaiting(): void {
    this.offReady?.();
    this.offReady = undefined;
  }

  private send(placement: Placement, until: number | undefined): SendHandle {
    const { client, random, now } = this.ctx;
    // This CheckIn says where we are now: a renumbered one waiting for the radio is covered.
    this.stopWaiting();
    const t = now();
    const messageId = randomUint32(random);
    const prev = this.open;
    const privacy = sharedFields(placement, sharingFor(prev, this.privacy), prev, this.zoneOf);
    const head = { id: messageId, sender: client.myNodeNum, time: unixSeconds(t) };
    const message = checkInMessage(head, placement, privacy);
    if (until !== undefined) message.until = unixSeconds(until);
    const handle = client.sendAppMessage(message);
    this.open = {
      placement,
      messageId,
      checkedInAt: prev?.checkedInAt ?? t,
      modeSince: prev && prev.placement.mode === placement.mode ? prev.modeSince : t,
      ...privacy,
    };
    if (until !== undefined) this.open.until = until;
    this.emit('change', this.open);
    this.syncSharing();
    return handle;
  }

  /**
   * Takes back a check-in these services did not make: the one the hunter had before the app was
   * relaunched or the radio linked again (core's SafetyKeeper). Nothing is sent: the party heard it
   * already. Returns false, changing nothing, when a check-in is already open here.
   */
  restore(open: OpenCheckIn): boolean {
    if (this.open) return false;
    this.open = { ...open };
    this.emit('change', this.open);
    // A policy learned meanwhile (Zone only) applies to it at once.
    this.followPrivacy();
    return true;
  }

  /** Checks out and stops sharing location. */
  checkOut(): SendHandle {
    if (!this.open) throw new CheckInError('Not checked in');
    const { client, random, now } = this.ctx;
    const out: OwnCheckOut = { checkInId: this.open.messageId, sentAt: unixSeconds(now()) };
    const handle = client.sendAppMessage({
      type: AppMessageType.CheckOut,
      id: randomUint32(random),
      sender: client.myNodeNum,
      time: out.sentAt,
      checkInId: out.checkInId,
    });
    this.lastOut = out;
    this.open = null;
    this.emit('change', null);
    this.syncSharing();
    return handle;
  }

  private validate(p: Placement): void {
    if (!this.ctx.client.myNodeNum) throw new CheckInError(RADIO_NOT_CONNECTED);
    if (CLUB_ONLY_MODES.includes(p.mode) && !this.clubModes) {
      throw new CheckInError('At a stand and In a zone need a club');
    }
    const problem = placementProblem(p);
    if (problem) throw new CheckInError(problem);
  }
}
