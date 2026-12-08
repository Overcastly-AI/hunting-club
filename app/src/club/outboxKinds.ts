/**
 * What the club outbox (outbox.ts) holds: a renamed hunter's name (nameSync.ts), and an admin's
 * map edits (edits.ts): properties, stands and areas (`propertyLine` is the club's one line queued
 * by an app from before properties, still sent if it waits). Kept apart from outbox.ts so the
 * database migrations read the list without loading the club code.
 */
export const OUTBOX_KINDS = ['name', 'propertyLine', 'stand', 'area', 'property'] as const;
export type OutboxKind = (typeof OUTBOX_KINDS)[number];

/**
 * The id prefix of a property this phone made from the club's line saved before properties (the
 * properties migration), until the next sync brings the club's own: `line:<club id>`.
 */
export const SAVED_LINE_PREFIX = 'line:';
