/**
 * The app message wire format as data (appPort.ts): FIELDS (one entry per field: number, wire
 * kind, validation), the packed points of a shared shape, and APP_MESSAGE_SCHEMAS (per type:
 * which fields, which are required, size budget). Field numbers are part of the wire format.
 */
import { BinaryReader, BinaryWriter } from '@bufbuild/protobuf/wire';
import { UINT32_MAX } from '@huntclub/shared';
import {
  CheckInMode,
  HARVEST_SEX_CODES,
  HelpAnswer,
  LOCATION_SHARE_CODES,
  SharedShapeKind,
  enumValues,
} from '../domain';
import {
  AppCodecError,
  AppMessageType,
  MAX_APP_PAYLOAD_BYTES,
  type AppMessage,
  type LatLon,
} from './appMessages';

/** The keys of each member of a union, together. */
type KeysOfEach<T> = T extends unknown ? keyof T : never;
/** Every property any app message can carry (except `type`). */
export type FieldName = Exclude<KeysOfEach<AppMessage>, 'type'>;

// ---- Field table ----

export type FieldSpec =
  /** uint32 sent as fixed32 (ids, node numbers). `nonZero`: 0 is invalid on encode and absent on decode. */
  | { kind: 'fixed32'; no: number; nonZero?: boolean }
  /** uint32 sent as varint. `omitZero`: 0 is not written and decodes as absent. */
  | { kind: 'varint'; no: number; omitZero?: boolean }
  /**
   * numeric enum sent as varint; `omitValue` (the enum's default) is not written. Only `values`
   * are written; a value this build doesn't know (from a newer app) reads as absent, or as
   * `unknownAs` when absent would claim too much, and the message is kept.
   */
  | { kind: 'enum'; no: number; values: readonly number[]; omitValue?: number; unknownAs?: number }
  /** UTF-8 string; empty is not written. */
  | { kind: 'string'; no: number }
  /** LatLon as two sfixed32 fields in 1e-7 degrees. */
  | { kind: 'latlon'; latNo: number; lonNo: number }
  /**
   * A list of LatLon, packed into one length-delimited field: fixed-point ints at
   * SHARED_SHAPE_PRECISION_DEG, the first point whole and each next one as the difference from
   * the one before, every value a zigzag varint (protobuf sint32), lat before lon. At least one
   * point; an empty list is not written.
   */
  | { kind: 'points'; no: number };

/**
 * Field numbers are part of the wire format: never renumber or reuse one.
 * `checkInId` and `ackedId` share number 9 ("referenced message id"); no
 * message type carries both. In a HelpReply or HelpEnded, `ackedId` is the HelpRequest's id.
 */
export const FIELDS: Readonly<Record<FieldName, FieldSpec>> = {
  id: { kind: 'fixed32', no: 1, nonZero: true },
  sender: { kind: 'fixed32', no: 2, nonZero: true },
  time: { kind: 'varint', no: 3, omitZero: true },
  mode: { kind: 'enum', no: 4, values: enumValues(CheckInMode) },
  standId: { kind: 'varint', no: 5 },
  zoneId: { kind: 'varint', no: 6 },
  pin: { kind: 'latlon', latNo: 7, lonNo: 8 },
  checkInId: { kind: 'fixed32', no: 9, nonZero: true },
  ackedId: { kind: 'fixed32', no: 9, nonZero: true },
  subject: { kind: 'fixed32', no: 10, nonZero: true },
  version: { kind: 'varint', no: 11 },
  note: { kind: 'string', no: 12 },
  species: { kind: 'string', no: 13 },
  sex: {
    kind: 'enum',
    no: 14,
    values: Object.values(HARVEST_SEX_CODES),
    omitValue: HARVEST_SEX_CODES.unknown,
  },
  until: { kind: 'varint', no: 15, omitZero: true },
  shape: { kind: 'enum', no: 16, values: enumValues(SharedShapeKind) },
  label: { kind: 'string', no: 17 },
  points: { kind: 'points', no: 18 },
  answer: { kind: 'enum', no: 19, values: enumValues(HelpAnswer) },
  propertyId: { kind: 'varint', no: 20 },
  // An unknown share never grants exact: it reads as zone only (no pin, no stand).
  share: {
    kind: 'enum',
    no: 21,
    values: Object.values(LOCATION_SHARE_CODES),
    unknownAs: LOCATION_SHARE_CODES.zone,
  },
  policy: { kind: 'enum', no: 22, values: Object.values(LOCATION_SHARE_CODES) },
  pinAge: { kind: 'varint', no: 23, omitZero: true },
};

// ---- Shared shapes (pins, lines and areas in a direct message) ----

/** How far from 0 each axis of a point may go, in degrees: the one range for every LatLon. */
const DEGREE_LIMITS: Readonly<Record<keyof LatLon, number>> = { lat: 90, lon: 180 };

/** Resolution of a shared shape's points: 1e-5 degree, about 1.1 m north-south. */
export const SHARED_SHAPE_PRECISION_DEG = 1e-5;
const POINT_UNITS_PER_DEG = Math.round(1 / SHARED_SHAPE_PRECISION_DEG);

/** Bytes of a varint holding `value` (a uint32). */
export const varintSize = (value: number): number => {
  let size = 1;
  for (let v = value >>> 0; v >= 0x80; v >>>= 7) size++;
  return size;
};
/** Protobuf zigzag (sint32): small negative numbers stay small. */
const zigzag = (n: number) => ((n << 1) ^ (n >> 31)) >>> 0;
const tagSize = (no: number) => varintSize(no << 3);
const fieldNo = (name: FieldName) => {
  const spec = FIELDS[name];
  return spec.kind === 'latlon' ? spec.latNo : spec.no;
};

/**
 * The fixed limits of a shared shape, and the most points one can carry. The shape must fit one
 * LoRa packet: the 200-byte app payload cap under the spec's budget (APP_MESSAGE_SCHEMAS), never
 * split across packets. `maxPoints` is computed from the wire layout above for the worst case
 * every allowed shape can reach: the biggest id, sender and time, the longest label, the first
 * point at the far corner of the globe and every next point a full `maxSpanDeg` away on both
 * axes. Any shape inside these limits fits; `sharedShapeProblem` (sharedShape.ts) refuses the
 * rest.
 */
export const SHARED_SHAPE_LIMITS = (() => {
  /** The label's longest UTF-8 encoding, in bytes (ASCII: one per letter). */
  const labelMaxBytes = 24;
  /**
   * How far apart, in degrees of latitude or longitude, a shape's points may be: about 5.5 miles
   * north to south, and 3.5 to 4.5 miles east to west across the lower 48. It keeps every
   * difference between neighbouring points to a 2-byte varint.
   */
  const maxSpanDeg = 0.08;
  const budget = MAX_APP_PAYLOAD_BYTES - 1; // Strictly under the type's budget.
  const fixed32 = (name: FieldName) => tagSize(fieldNo(name)) + 4;
  const header =
    2 +
    fixed32('id') +
    fixed32('sender') +
    tagSize(fieldNo('time')) +
    varintSize(0xffffffff) +
    tagSize(fieldNo('shape')) +
    varintSize(Math.max(...enumValues(SharedShapeKind))) +
    tagSize(fieldNo('label')) +
    varintSize(labelMaxBytes) +
    labelMaxBytes +
    tagSize(fieldNo('points'));
  // Rounding to whole units can add one unit to a span.
  const step = varintSize(zigzag(Math.round(maxSpanDeg * POINT_UNITS_PER_DEG) + 1));
  const first =
    varintSize(zigzag(-DEGREE_LIMITS.lat * POINT_UNITS_PER_DEG)) +
    varintSize(zigzag(-DEGREE_LIMITS.lon * POINT_UNITS_PER_DEG));
  const size = (points: number) => {
    const packed = first + (points - 1) * 2 * step;
    return header + varintSize(packed) + packed;
  };
  let maxPoints = 1;
  while (size(maxPoints + 1) <= budget) maxPoints++;
  return { labelMaxBytes, maxSpanDeg, maxPoints, worstCaseBytes: size(maxPoints) } as const;
})();

/** True when `deg` is a real `axis` value: finite and within its range. */
const isDegrees = (deg: unknown, axis: keyof LatLon): deg is number =>
  typeof deg === 'number' && Number.isFinite(deg) && Math.abs(deg) <= DEGREE_LIMITS[axis];

/** True when `p` is a point on the globe (both axes in range), sent or heard. */
export const isLatLon = (p: Partial<LatLon> | undefined): p is LatLon =>
  isDegrees(p?.lat, 'lat') && isDegrees(p?.lon, 'lon');

/** `p`'s `axis` in degrees, refused (AppCodecError) when not a real value in range. */
function degrees(name: string, p: LatLon | undefined, axis: keyof LatLon): number {
  const deg = p?.[axis];
  if (!isDegrees(deg, axis)) invalid(`${name}.${axis}`, 'is out of range');
  return deg;
}

function toUnits(name: string, p: LatLon | undefined): [number, number] {
  const unit = (axis: keyof LatLon) => Math.round(degrees(name, p, axis) * POINT_UNITS_PER_DEG);
  return [unit('lat'), unit('lon')];
}

export function packPoints(name: string, value: unknown): Uint8Array {
  if (!Array.isArray(value)) invalid(name, 'must be a list of points');
  const w = new BinaryWriter();
  let last: [number, number] = [0, 0];
  for (const p of value as readonly LatLon[]) {
    const [lat, lon] = toUnits(name, p);
    w.sint32(lat - last[0]).sint32(lon - last[1]);
    last = [lat, lon];
  }
  return w.finish();
}

export function unpackPoints(name: string, bytes: Uint8Array): LatLon[] {
  const r = new BinaryReader(bytes);
  const points: LatLon[] = [];
  let lat = 0;
  let lon = 0;
  while (r.pos < r.len) {
    lat += r.sint32();
    if (r.pos >= r.len) invalid(name, 'has a point with no longitude');
    lon += r.sint32();
    const point = { lat: lat / POINT_UNITS_PER_DEG, lon: lon / POINT_UNITS_PER_DEG };
    if (!isLatLon(point)) invalid(name, 'is out of range');
    points.push(point);
  }
  return points;
}

// ---- Per-type schemas ----

export interface AppMessageSchema {
  /** Fields besides the common id/sender/time, in wire order. */
  fields: readonly FieldName[];
  required: readonly FieldName[];
  /**
   * Size budget from docs/SPEC.md "Message types": an encoded payload should
   * be strictly smaller. A design target checked by tests and by
   * `isWithinBudget` (the UI shortens notes to fit); the encoder only
   * enforces the 200-byte hard cap, so a safety message is never refused
   * over a soft budget.
   */
  budget: number;
}

export const COMMON_FIELDS: readonly FieldName[] = ['id', 'sender', 'time'];
export const COMMON_REQUIRED: readonly FieldName[] = ['id', 'sender'];
const ZONE_PLACE_FIELDS: readonly FieldName[] = ['propertyId', 'zoneId'];
const PLACEMENT_FIELDS: readonly FieldName[] = ['mode', 'standId', ...ZONE_PLACE_FIELDS, 'pin'];

export const APP_MESSAGE_SCHEMAS: Readonly<Record<AppMessageType, AppMessageSchema>> = {
  [AppMessageType.CheckIn]: {
    fields: [...PLACEMENT_FIELDS, 'until', 'share'],
    required: ['mode'],
    budget: 40,
  },
  [AppMessageType.CheckOut]: { fields: ['checkInId'], required: [], budget: 40 },
  [AppMessageType.HelpRequest]: {
    fields: [...PLACEMENT_FIELDS, 'note', 'pinAge'],
    required: [],
    budget: 60,
  },
  [AppMessageType.Receipt]: { fields: ['ackedId'], required: ['ackedId'], budget: 20 },
  [AppMessageType.HarvestShare]: {
    fields: [...PLACEMENT_FIELDS, 'species', 'sex', 'note', 'share'],
    required: ['species'],
    budget: 80,
  },
  // Spec: the version number and the location policy (no byte figure given).
  [AppMessageType.StandListVersion]: {
    fields: ['version', 'policy'],
    required: ['version'],
    budget: 32,
  },
  [AppMessageType.OverdueAlert]: {
    fields: ['subject', 'checkInId', ...PLACEMENT_FIELDS],
    required: ['subject'],
    budget: 40,
  },
  // One LoRa packet, never fragmented: the hard cap is the budget (SHARED_SHAPE_LIMITS).
  [AppMessageType.SharedShape]: {
    fields: ['shape', 'label', 'points'],
    required: ['shape', 'points'],
    budget: MAX_APP_PAYLOAD_BYTES,
  },
  [AppMessageType.HelpReply]: {
    fields: ['subject', 'ackedId', 'answer'],
    required: ['subject', 'ackedId', 'answer'],
    budget: 32,
  },
  [AppMessageType.HelpEnded]: { fields: ['ackedId'], required: ['ackedId'], budget: 24 },
  // Both ids absent: off the property.
  [AppMessageType.ZonePresence]: { fields: ZONE_PLACE_FIELDS, required: [], budget: 32 },
};

/** Size budgets by type (derived from APP_MESSAGE_SCHEMAS). */
export const APP_MESSAGE_BUDGETS = Object.fromEntries(
  Object.entries(APP_MESSAGE_SCHEMAS).map(([t, s]) => [t, s.budget]),
) as Readonly<Record<AppMessageType, number>>;

export function schemaFor(type: number): AppMessageSchema {
  const schema = APP_MESSAGE_SCHEMAS[type as AppMessageType];
  if (!schema) throw new AppCodecError('unknown-type', 'Unknown app message type');
  return schema;
}

export const isUint32 = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= UINT32_MAX;

export function invalid(name: string, why: string): never {
  throw new AppCodecError('invalid-field', `${name} ${why}`);
}

export const toE7 = (name: string, p: LatLon | undefined, axis: keyof LatLon): number =>
  Math.round(degrees(name, p, axis) * 1e7);
