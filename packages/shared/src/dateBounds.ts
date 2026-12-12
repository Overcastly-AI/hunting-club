// Date bounds on what clients send: one rule for the club API (with its injected clock) and the
// forms. Only inputs are held to them; stored dates are read as they are.
import { DAY_MS, HOUR_MS, MINUTE_MS } from './time';

/**
 * How far ahead of the checking clock a sender's clock may run (a phone set a few minutes fast,
 * or the club API's clock a little behind the web admin's).
 */
export const CLOCK_SKEW_MS = 15 * MINUTE_MS;

/**
 * How far ahead of the club API's clock a harvest may be dated. Wider than CLOCK_SKEW_MS: a
 * harvest is stamped by the phone's own clock, offline, and may reach the club long after, so a
 * phone set fast must not have it refused for good. A day still refuses a date typed far ahead.
 */
export const HARVEST_CLOCK_SKEW_MS = 24 * HOUR_MS;

/** How long a new member invite can stay valid, in days: the web admin offers these, the first by default. */
export const INVITE_DAYS = [7, 14, 30] as const;

/** The longest an invite may stay valid, in days: the longest one offered. */
export const INVITE_DAYS_MAX = Math.max(...INVITE_DAYS);

/** True when `iso` is no later than `now`, give or take `skewMs` (the sender's clock). */
export const isNotFuture = (iso: string, now: Date, skewMs = CLOCK_SKEW_MS): boolean =>
  Date.parse(iso) <= now.getTime() + skewMs;

/**
 * The latest a guest pass may end, in days ahead: a year (a leap one), so a pass can cover a
 * whole season and the next one's start, but a date typed far ahead is refused.
 */
export const GUEST_PASS_DAYS_MAX = 366;

/** True when `iso` is at most `days` ahead of `now`, give or take CLOCK_SKEW_MS (the sender's clock). */
const isWithinDays = (iso: string, now: Date, days: number): boolean =>
  Date.parse(iso) <= now.getTime() + days * DAY_MS + CLOCK_SKEW_MS;

/** True when an invite expiring at `expiresAt` stays valid at most INVITE_DAYS_MAX from `now`. */
export const isInviteExpiryInReach = (expiresAt: string, now: Date): boolean =>
  isWithinDays(expiresAt, now, INVITE_DAYS_MAX);

/** True when a guest pass ending at `endsAt` ends at most GUEST_PASS_DAYS_MAX from `now`. */
export const isGuestPassEndInReach = (endsAt: string, now: Date): boolean =>
  isWithinDays(endsAt, now, GUEST_PASS_DAYS_MAX);

/**
 * The season range an admin may pick for a harvest report (YYYY-MM-DD, inclusive): within these
 * years, and at most `maxDays` long. A season is a few months; a range of centuries would draw a
 * row for every week of it.
 */
export const SEASON_BOUNDS = {
  earliest: '2000-01-01',
  latest: '2099-12-31',
  maxDays: 366,
} as const;

/** The date rules' own words (the club API and the forms say them as they are). */
export const DATE_PROBLEMS = {
  inviteTooLong: `An invite can stay valid for up to ${INVITE_DAYS_MAX} days.`,
  guestPassTooLong: `A guest pass can end up to a year (${GUEST_PASS_DAYS_MAX} days) ahead.`,
  guestPassDay: 'Pick the day the guest pass ends.',
  guestPassPast: 'Pick today or a later day for the guest pass to end.',
  harvestAhead: 'The harvest date cannot be in the future.',
  seasonOrder: 'Pick a season end on or after its start.',
  seasonRange: `Pick a season of up to a year, between ${SEASON_BOUNDS.earliest.slice(0, 4)} and ${SEASON_BOUNDS.latest.slice(0, 4)}.`,
} as const;
