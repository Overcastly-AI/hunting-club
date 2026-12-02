/**
 * What the club outbox (outbox.ts) holds: a renamed hunter's name (nameSync.ts), and an admin's
 * map edits (edits.ts): the property line, stands and areas. Kept apart from outbox.ts so the database
 * migrations read the list without loading the club code.
 */
export const OUTBOX_KINDS = ['name', 'propertyLine', 'stand', 'area'] as const;
export type OutboxKind = (typeof OUTBOX_KINDS)[number];
