// Field-level validation rules reused by the entity schemas in club.ts.
// Each limit is defined once here; the schemas only compose them.
import { z } from 'zod';
import { isTimeZone } from './clock';
import { SHAPE_LIMITS } from './limits';

/** Largest unsigned 32-bit integer: Meshtastic node numbers and stand/zone mesh ids. */
export const UINT32_MAX = 0xffff_ffff;

/** Club and party channel keys are AES-256 Meshtastic PSKs. */
export const CHANNEL_KEY_BYTES = 32;

/** Invite tokens: 256 random bits as lowercase hex (carried in the Club QR code). */
export const INVITE_TOKEN_BYTES = 32;

export const NOTES_MAX = 500;
/** Harvest species, e.g. "Deer" (app form, club data). */
export const SPECIES_MAX = 40;

export const idSchema = z.uuid();
/**
 * A Cognito user's `sub`: 8-4-4-4-12 hex. Not `z.uuid()`, which also requires the RFC 9562
 * variant bits; Cognito subs don't always have them (e.g. `…-fdfc-…`).
 */
export const userIdSchema = z.guid();
export const timestampSchema = z.iso.datetime();

/**
 * Text that must have 1..max characters after trimming (stored trimmed). The read rule for stored
 * names; a name a client sends goes through singleLineText.
 */
export const trimmedText = (max: number) => z.string().trim().min(1).max(max);

/**
 * The text rules' own words, said as they are by the club API and the editors. They name the
 * rule and never repeat what was typed.
 */
export const TEXT_PROBLEMS = {
  singleLine: 'Use one line, with no line breaks or hidden control characters.',
  notes: 'Notes can have line breaks and tabs, but no hidden control characters.',
} as const;

/** Control characters (C0, DEL, C1) and the Unicode line and paragraph separators. */
const LINE_BREAK_OR_CONTROL = /[\p{Cc}\p{Zl}\p{Zp}]/u;
/** Control characters but the line breaks (\n, \r) and tab notes may hold. */
const CONTROL_BUT_LINE_BREAK = /(?![\t\n\r])\p{Cc}/u;

/**
 * A name a client sends (a club, property, zone or stand name, a species): trimmedText on one
 * line, with no line break or control character. Stored names are read with trimmedText, so a
 * name saved before this rule still loads.
 */
export const singleLineText = (max: number) =>
  trimmedText(max).refine((text) => !LINE_BREAK_OR_CONTROL.test(text), {
    message: TEXT_PROBLEMS.singleLine,
  });

/** Free-text notes as stored: trimmed, at most NOTES_MAX characters after trimming. */
export const storedNotesSchema = z.string().trim().max(NOTES_MAX);

/** Notes a client sends: storedNotesSchema, line breaks and tabs kept, no other control character. */
export const notesSchema = storedNotesSchema.refine((text) => !CONTROL_BUT_LINE_BREAK.test(text), {
  message: TEXT_PROBLEMS.notes,
});

/** A harvest's species as a client sends it (the app's harvest form and the club API). */
export const speciesSchema = singleLineText(SPECIES_MAX);

const TEXT_PROBLEM_WORDS: ReadonlySet<string> = new Set(Object.values(TEXT_PROBLEMS));

/**
 * What an editor says for a refused text field: a text rule's own words (TEXT_PROBLEMS) when that
 * rule refused it, else `fallback` (the field's own words: blank, too long).
 */
export const textProblem = (issues: readonly { message: string }[], fallback: string): string =>
  issues.find((issue) => TEXT_PROBLEM_WORDS.has(issue.message))?.message ?? fallback;
export const latitudeSchema = z.number().min(-90).max(90);
export const longitudeSchema = z.number().min(-180).max(180);
export const uint32Schema = z.number().int().min(0).max(UINT32_MAX);
/**
 * Stand and zone radio ids, stored: counted by the server from 1, or derived on a phone that made
 * the place offline (meshIds.ts). Never reused.
 */
export const meshIdSchema = z.number().int().min(1).max(UINT32_MAX);

/** A GeoJSON position: [lon, lat] in range, nothing else (no altitude). */
export const positionSchema = z.tuple([longitudeSchema, latitudeSchema]);

/** One ring (outer ring or hole): up to SHAPE_LIMITS.ringCorners corners plus its closing repeat. */
const ringSchema = z.array(positionSchema).max(SHAPE_LIMITS.ringCorners + 1, {
  message: `a ring can have up to ${SHAPE_LIMITS.ringCorners} corners`,
});
/** One polygon's rings: its outer ring, then its holes. */
const polygonRingsSchema = z.array(ringSchema).max(SHAPE_LIMITS.rings, {
  message: `a polygon can have up to ${SHAPE_LIMITS.rings} rings`,
});

type ShapeCoordinates = { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown[][] };

/** Every ring of a shape as sent (each part's outer ring and holes), empty ones included. */
export const shapeRingsAsSent = (polygon: ShapeCoordinates): unknown[][] =>
  (polygon.type === 'Polygon'
    ? [polygon.coordinates]
    : (polygon.coordinates as unknown[][][])
  ).flat();

/** Every position in a shape, every ring and part counted. */
const positionCount = (polygon: ShapeCoordinates) =>
  shapeRingsAsSent(polygon).reduce((sum, ring) => sum + ring.length, 0);

/**
 * A GeoJSON Polygon or MultiPolygon (property lines, zones): strict objects of in-range
 * [lon, lat] positions, holes included, within SHAPE_LIMITS (limits.ts). The shape rules
 * (propertyLine.ts) then judge its outer rings.
 */
export const polygonSchema = z
  .discriminatedUnion('type', [
    z.strictObject({ type: z.literal('Polygon'), coordinates: polygonRingsSchema }),
    z.strictObject({
      type: z.literal('MultiPolygon'),
      coordinates: z.array(polygonRingsSchema).max(SHAPE_LIMITS.parts, {
        message: `a shape can have up to ${SHAPE_LIMITS.parts} parts`,
      }),
    }),
  ])
  .refine((polygon) => positionCount(polygon) <= SHAPE_LIMITS.positions, {
    message: `a shape can have up to ${SHAPE_LIMITS.positions} corners in all`,
  });
export type Polygon = z.infer<typeof polygonSchema>;

/** Meshtastic LoRa region code, e.g. 'US'. */
export const regionSchema = z.string().regex(/^[A-Z0-9_]{2,12}$/);
/** The longest IANA time zone name kept (the longest real one is about 30 characters). */
export const TIME_ZONE_MAX = 64;
/** Why a time zone was refused: in the rule's words, as the club API says it. */
export const TIME_ZONE_PROBLEM = 'Pick a time zone from the list.';
/** A club's IANA time zone ("America/Chicago"), checked with Intl (clock.ts isTimeZone). */
export const timeZoneSchema = z
  .string()
  .max(TIME_ZONE_MAX)
  .refine(isTimeZone, { message: TIME_ZONE_PROBLEM });
export const planIdSchema = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/);
export const stripeEventIdSchema = z.string().regex(/^evt_[A-Za-z0-9_]+$/);
export const inviteTokenSchema = z
  .string()
  .regex(new RegExp(`^[0-9a-f]{${INVITE_TOKEN_BYTES * 2}}$`));
export const channelKeySchema = z
  .instanceof(Uint8Array)
  .refine((key) => key.length === CHANNEL_KEY_BYTES, {
    message: `channel key must be ${CHANNEL_KEY_BYTES} bytes`,
  });

/** Both coordinates or neither (refinement for objects with optional lat/lon). */
export function hasLatLonPair(value: { lat?: number | undefined; lon?: number | undefined }) {
  return (value.lat === undefined) === (value.lon === undefined);
}
export const LAT_LON_PAIR_MESSAGE = 'lat and lon must be given together';

/**
 * A quick check before asking for a sign-in code: something@something.something, no
 * spaces. Cognito makes the real decision; this only catches typos early.
 */
export function isPlausibleEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}
