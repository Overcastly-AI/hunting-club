/**
 * Every tunable in @huntclub/core, in one place, so the field test can
 * adjust airtime and safety timing without hunting through modules.
 * Services take partial overrides of their section.
 *
 * Fixed product rules (the 3-person free-party cap) are not tunables and
 * live with their logic (party.ts).
 */
import { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS } from '@huntclub/shared';

/** Time units in ms, defined once in @huntclub/shared (time.ts). */
export { DAY_MS, HOUR_MS, MINUTE_MS, SECOND_MS };

/**
 * Most records of one kind the safety state keeps on the phone (core's SafetyKeeper): overdue
 * alerts already sent, others' Ask for a Hand still open or closed. Older ones are long past.
 */
export const KEPT_SAFETY_RECORDS = 64;

/**
 * How far another phone's clock may be off ours when a time it sent (a CheckIn's `since`) is the
 * only start we have for its outing: a position heard up to this long before that time still
 * counts (position.ts). Only a fallback: the time this phone heard the CheckIn is used when known.
 * Also how far a CheckIn's own time may be from when this phone heard it before it is read as
 * the heard time instead (`onOurClock`): the overdue deadline counts from it.
 */
export const SENDER_CLOCK_SKEW_MS = 5 * MINUTE_MS;

/**
 * Our CheckOut or HelpEnded goes again, for a late copy of what it ended, at most this often
 * (SafetyOutbox.repeat): `overdue.repeatCheckOutMs` and `helpEnded.repeatMs`.
 */
const SAFETY_REPEAT_MS = 5 * MINUTE_MS;

/** Exponential backoff: the delay before retry n is initialMs * factor^(n-1), at most maxMs. */
export interface RetrySchedule {
  /** Delay before the first retry. */
  initialMs: number;
  /** Multiplier per retry. */
  factor: number;
  /** Longest delay between retries. */
  maxMs: number;
  /** ± fraction of random jitter on each delay. */
  jitter: number;
}

export interface CoreConfig {
  receipts: {
    /** Receipts a single sender can trigger in a burst. */
    burst: number;
    /** One more receipt per sender is allowed every this many ms. */
    refillMs: number;
    /** A repeat of the same message (a sender retry) is answered again at most this often. */
    repeatMinMs: number;
    /** Random delay before sending, so phones that heard the same message don't collide. */
    jitterMs: number;
  };
  /** Ask for a Hand's retries (and an answer's, HelpInbox). */
  help: RetrySchedule;
  /** Our Ask for a Hand once we ended it ("I'm OK" or check-out). */
  helpEnded: {
    /**
     * A copy of our ended request heard still going round (someone missed our HelpEnded) sends
     * our HelpEnded again, at most this often, to save airtime (as `overdue.repeatCheckOutMs`).
     */
    repeatMs: number;
  };
  /**
   * A position-sharing write the radio failed (a lone set_channel, no reboot: LocationShare) is
   * tried again on this schedule while the radio stays connected, until it takes.
   */
  sharingRetry: RetrySchedule;
  overdue: {
    /** Overdue = sunset + this (club admins can change it). */
    graceMinutes: number;
    /** At our own deadline we prompt first; with no answer for this long, the alert goes out. */
    selfPromptMinutes: number;
    /** "Still out? Extend N min." */
    extendMinutes: number;
    /**
     * Other phones wait this long past someone's deadline before alerting.
     * A little longer than selfPromptMinutes, so that hunter's own phone
     * (prompt, extend or alert) speaks first.
     */
    othersDelayMinutes: number;
    /** Extra random delay so one phone speaks for the party. */
    alertJitterMs: number;
    /** How often open check-ins are evaluated. */
    checkIntervalMs: number;
    /**
     * A late OverdueAlert about a check-in we checked out of (someone missed our CheckOut) sends
     * our CheckOut again, at most this often, to save airtime.
     */
    repeatCheckOutMs: number;
  };
  checkIn: {
    /** A member's CheckIn this soon after their previous one is a mode change in the same outing. */
    sameOutingMs: number;
  };
  /** ZonePresence (zone only, docs/SPEC.md "Zone-only messages"). */
  zonePresence: {
    /**
     * ZONE_DWELL: a new property or zone is said only once the phone's fixes have kept giving it
     * this long and at least `dwellFixes` times (whichever is later), so a hunter walking along a
     * zone line doesn't flap.
     */
    dwellMs: number;
    dwellFixes: number;
    /** How often the phone looks where it is (ZonePresenceOptions.locate) while sharing zone only. */
    fixEveryMs: number;
    /** ZONE_KEEPALIVE: the zone is said again this often, so freshness works. */
    keepAliveMs: number;
  };
  delivery: {
    /**
     * A radio heard on a channel this recently counts as one that should get a group message
     * ("Delivered to N of M"). Stock firmware sends device telemetry every 30 min.
     */
    groupHeardMs: number;
  };
  party: {
    /** After joining, listen this long for the other members' node info before deciding the party is full. */
    discoveryMs: number;
    /** Save a member's last-heard time at most this often (writes to the store). */
    lastHeardSaveMs: number;
  };
}

export const CORE_CONFIG: Readonly<CoreConfig> = {
  receipts: { burst: 3, refillMs: 20_000, repeatMinMs: MINUTE_MS, jitterMs: 3_000 },
  help: { initialMs: 20_000, factor: 2, maxMs: 5 * MINUTE_MS, jitter: 0.2 },
  helpEnded: { repeatMs: SAFETY_REPEAT_MS },
  sharingRetry: { initialMs: 5 * SECOND_MS, factor: 2, maxMs: MINUTE_MS, jitter: 0 },
  overdue: {
    graceMinutes: 30,
    selfPromptMinutes: 10,
    extendMinutes: 30,
    othersDelayMinutes: 12,
    alertJitterMs: MINUTE_MS,
    checkIntervalMs: MINUTE_MS,
    repeatCheckOutMs: SAFETY_REPEAT_MS,
  },
  checkIn: { sameOutingMs: 16 * HOUR_MS },
  zonePresence: {
    dwellMs: 30 * SECOND_MS,
    dwellFixes: 2,
    fixEveryMs: 15 * SECOND_MS,
    keepAliveMs: 10 * MINUTE_MS,
  },
  delivery: { groupHeardMs: HOUR_MS },
  party: { discoveryMs: 30_000, lastHeardSaveMs: 5 * MINUTE_MS },
};
