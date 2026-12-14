/**
 * Our Ask for a Hand as HelpRequester keeps it (help.ts): its state, the copy kept on the phone,
 * its options, and where a HelpRequest says we are checked in.
 */
import type { HelpRequest, LatLon } from '@huntclub/mesh';
import type { CheckInController } from './checkIn';
import { zoneWhereFields } from './placement';
import type { HelpResponse } from './helpAnswers';
import type { HelpRetrySchedule } from './retry';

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

/** Where a HelpRequest says we are checked in (mode, stand or zone), when checked in. */
export function helpCheckInFields(
  checkIns: CheckInController | undefined,
): Pick<HelpRequest, 'mode' | 'standId' | 'zoneId' | 'propertyId'> {
  const open = checkIns?.current;
  if (!open) return {};
  // Sharing zone only: the zone our club knows, beside the exact pin (the override).
  if (checkIns?.share === 'zone')
    return { mode: open.placement.mode, ...zoneWhereFields(open.where) };
  const p = open.placement;
  return {
    mode: p.mode,
    ...('standId' in p && p.standId ? { standId: p.standId } : {}),
    ...('zoneId' in p && p.zoneId ? { zoneId: p.zoneId } : {}),
  };
}
