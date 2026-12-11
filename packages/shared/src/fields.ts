// Field-level validation rules reused by the entity schemas in club.ts.
// Each limit is defined once here; the schemas only compose them.
import { z } from 'zod';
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

/** Text that must have 1..max characters after trimming (stored trimmed). */
export const trimmedText = (max: number) => z.string().trim().min(1).max(max);

/** Free-text notes: stored trimmed, at most NOTES_MAX characters after trimming. */
export const notesSchema = z.string().trim().max(NOTES_MAX);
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

/** Every position in a shape, every ring and part counted. */
const positionCount = (polygon: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown[][] }) =>
  (polygon.type === 'Polygon' ? [polygon.coordinates] : (polygon.coordinates as unknown[][][]))
    .flat()
    .reduce((sum, ring) => sum + ring.length, 0);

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
