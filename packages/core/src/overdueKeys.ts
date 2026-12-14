/** The keys OverdueMonitor remembers alerts and our own overdue prompt by (overdue.ts). */
import { MINUTE_MS } from './config';
import type { OpenCheckIn } from './openCheckIn';

export interface SelfPrompt {
  /** Which deadline it is (selfKeyOf). */
  key: string;
  overdueAt: number;
  alertAt: number;
  /** Until alertAt; undefined once it passed (the alert waits for the radio). */
  timer: unknown;
}

export const keyOf = (subject: number, deadline: number) => `${subject >>> 0}:${deadline}`;
/** Whom a keyOf key is about. */
export const subjectOfKey = (key: string) => Number(key.slice(0, key.indexOf(':')));

/**
 * Which of our own deadlines this is, without the radio's node number: the check-in (its time,
 * kept across mode changes and new radio links) and its extension.
 */
export const selfKeyOf = (mine: OpenCheckIn) => `self:${mine.checkedInAt}:${mine.until ?? 0}`;

/** A key about our own deadline: selfKeyOf's, or an earlier version's keyOf(our node, …). */
export const isSelfKey = (key: string, me: number) =>
  key.startsWith('self:') || (me !== 0 && key.startsWith(`${me >>> 0}:`));

/**
 * The prompt is still for this deadline: the same check-in and extension, moved by less than a
 * minute (a fix from elsewhere puts sunset seconds away; a grace change or extension moves more).
 */
export const sameDeadline = (p: Pick<SelfPrompt, 'key' | 'overdueAt'>, key: string, due?: number) =>
  p.key === key && due !== undefined && Math.abs(due - p.overdueAt) < MINUTE_MS;
