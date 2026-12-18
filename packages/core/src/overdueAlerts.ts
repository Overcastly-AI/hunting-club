/**
 * OverdueMonitor's alerts on the air (overdue.ts): the OverdueAlert sent about a hunter, once per
 * deadline, with where they are as far as it may say, and where a hunter is (their own location,
 * never anyone else's) for that pin and for their sunset.
 */
import { AppMessageType, randomUint32, type LatLon } from '@huntclub/mesh';
import { unixSeconds } from './context';
import type { OverdueContext } from './overdueContext';
import type { OverdueRecord } from './overdueRecord';
import { wirePlacement, zoneWhereFields } from './placement';
import type { Outing } from './position';
import { nodeLocation } from './overdueRules';

/** What the alert sender runs on. */
export interface AlertSenderDeps extends Pick<OverdueContext, 'ctx' | 'opts' | 'changed'> {
  readonly record: Pick<OverdueRecord, 'markAlerted'>;
}

export class AlertSender {
  constructor(private readonly deps: AlertSenderDeps) {}

  /** Sends the OverdueAlert about `subject`'s deadline `key`, unless one was sent already. */
  send(subject: number, checkInId: number, key: string, place: LatLon | undefined): void {
    const { ctx, opts, record, changed } = this.deps;
    if (!record.markAlerted(key)) return;
    changed();
    const { client, random, now } = ctx;
    const self = subject === client.myNodeNum;
    const mine = opts.checkIns.current;
    const member = opts.board.get(subject);
    const mode = self ? mine?.placement.mode : member?.mode;
    // Sharing zone only: the last zone only, never a point (nobody has it; research note, owner
    // question 3). An Ask for a Hand is how such a hunter shares their exact location.
    const zoneOnly = self ? opts.checkIns.share === 'zone' : member?.share === 'zone';
    // Otherwise their own last known point (never ours: locate), else the stand or zone their
    // check-in names (one of them: the alert stays inside its size budget), else nothing.
    const placement = self ? mine?.placement : member;
    const where = zoneOnly
      ? zoneWhereFields(self ? mine?.where : member)
      : place
        ? { pin: place }
        : placement
          ? wirePlacement(placement)
          : {};
    client.sendAppMessage({
      type: AppMessageType.OverdueAlert,
      id: randomUint32(random),
      sender: client.myNodeNum,
      time: unixSeconds(now()),
      subject,
      checkInId,
      ...where,
      ...(mode ? { mode } : {}),
    });
  }

  /**
   * `node`'s own last known location, never anyone else's: it can go out as their pin in an
   * OverdueAlert, so it must not be ours (that would send our position as theirs and searchers to
   * the wrong place). With `outing` (a pin to send), only a position heard on that outing
   * (position.ts): one from before the check-in or a check-out never goes out as where they are.
   */
  locate(node: number, outing?: Outing): LatLon | undefined {
    const { ctx, opts } = this.deps;
    if (opts.locationOf) return opts.locationOf(node);
    return nodeLocation(ctx.client, node, outing);
  }

  /**
   * Where to read `node`'s sunset: their location, else ours (the same ground: sunset differs by
   * seconds). Only for the deadline; never sent.
   */
  sunPlace(node: number): LatLon | undefined {
    const me = this.deps.ctx.client.myNodeNum;
    return this.locate(node) ?? (node === me ? undefined : this.locate(me));
  }
}
