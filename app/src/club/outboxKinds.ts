/**
 * What the club outbox (outbox.ts) holds: a renamed hunter's name (nameSync.ts), and an admin's
 * edits (edits.ts): properties, stands and zones (`propertyLine` is the club's one line queued
 * by an app from before properties, still sent if it waits), and the club's own details (`club`:
 * its name, radio region and overdue grace, from Edit club). Kept apart from outbox.ts so the
 * database migrations read the list without loading the club code.
 */
export const OUTBOX_KINDS = ['name', 'propertyLine', 'stand', 'zone', 'property', 'club'] as const;
export type OutboxKind = (typeof OUTBOX_KINDS)[number];

/**
 * Kinds the outbox held before (zones were `area` edits, keyed `area:<club>:<id>`), still allowed
 * by the database migrations that ran before the zones migration renamed them.
 */
export const RETIRED_OUTBOX_KINDS = ['area'] as const;

/**
 * The id prefix of a property this phone made from the club's line saved before properties (the
 * properties migration), until the next sync brings the club's own: `line:<club id>`.
 */
export const SAVED_LINE_PREFIX = 'line:';
