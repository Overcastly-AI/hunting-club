/**
 * Hunt Club app messages on Meshtastic private port 314.
 *
 * Wire layout (all payloads ≤ 200 bytes, most far smaller):
 *
 *   byte 0   protocol version (APP_PROTOCOL_VERSION)
 *   byte 1   message type (AppMessageType)
 *   byte 2+  protobuf wire-format fields
 *
 * The body is plain protobuf wire format, so receivers skip fields they
 * don't know (forward compatible) without a .proto build step.
 *
 * Everything about the format is data: FIELDS (one entry per field: number,
 * wire kind, validation) and APP_MESSAGE_SCHEMAS (per type: which fields,
 * which are required, size budget). One generic encoder and decoder walk
 * those tables; there is no per-type encode/decode code.
 *
 * No message body, key or note is ever logged by this package.
 */
import { BinaryReader, BinaryWriter, WireType } from '@bufbuild/protobuf/wire';
import { UINT32_MAX } from '@huntclub/shared';
import { encodeUtf8 } from '../runtime';
import {
  CheckInMode,
  HARVEST_SEX_CODES,
  HelpAnswer,
  LOCATION_SHARE_CODES,
  SharedShapeKind,
  type HarvestSex,
  type LocationShareCode,
  enumValues,
} from '../domain';

export {
  CheckInMode,
  HARVEST_SEX_CODES,
  HelpAnswer,
  LOCATION_SHARE_CODES,
  SharedShapeKind,
  type HarvestSex,
  type LocationShareCode,
} from '../domain';

export const HUNTCLUB_PORT = 314;
export const APP_PROTOCOL_VERSION = 1;
/** Hard cap for any app payload (spec). */
export const MAX_APP_PAYLOAD_BYTES = 200;

export enum AppMessageType {
  CheckIn = 1,
  CheckOut = 2,
  HelpRequest = 3,
  Receipt = 4,
  HarvestShare = 5,
  StandListVersion = 6,
  OverdueAlert = 7,
  SharedShape = 8,
  HelpReply = 9,
  HelpEnded = 10,
  ZonePresence = 11,
}

export interface LatLon {
  /** Degrees, WGS84. Stored on the wire at 1e-7 degree resolution. */
  lat: number;
  lon: number;
}

interface Base {
  /** Random uint32 chosen by the sender; with `sender` it identifies the message. */
  id: number;
  /** Meshtastic node number of the sender. */
  sender: number;
  /** Unix seconds; prefer GPS/radio time. Omit when unknown. */
  time?: number;
}

/** Where a hunter is on the club's ground: the property's and zone's mesh ids (both absent: off it). */
interface ZonePlace {
  /** The property's `mesh_id` (uint32, unique within the club). */
  propertyId?: number;
  /**
   * The zone's `mesh_id` (uint32, unique within the club). Wire field 6, named `areaId` before
   * zones: an older phone still reads it.
   */
  zoneId?: number;
}

/** Where a hunter is. Stands are optional: spot and moving use a pin or nothing. */
interface Placement extends ZonePlace {
  mode?: CheckInMode;
  /** The stand's `mesh_id` (uint32, unique within the club). */
  standId?: number;
  pin?: LatLon;
}

export interface CheckIn extends Base, Placement {
  type: AppMessageType.CheckIn;
  mode: CheckInMode;
  /**
   * Unix seconds the hunter expects to be out until, when they extended past
   * sunset + grace ("Still out? Extend 30 min"). Overdue is not raised
   * before this time.
   */
  until?: number;
  /**
   * What the hunter shares (LOCATION_SHARE_CODES): exact, or zone only (then never `pin` or
   * `standId`: only mode, property and zone). Absent from an app before Milestone 17: exact. A
   * value this build doesn't know reads as zone (decodeAppMessage), never as exact.
   */
  share?: LocationShareCode;
}

export interface CheckOut extends Base {
  type: AppMessageType.CheckOut;
  checkInId?: number;
}

export interface HelpRequest extends Base, Placement {
  type: AppMessageType.HelpRequest;
  note?: string;
  /**
   * How old the pin's fix was when this copy was sent (seconds; absent: taken as of `time`). Every
   * copy carries the sender's freshest fix: a receiver keeps the freshest pin it heard. An app
   * before this field skips it and keeps the first copy's pin.
   */
  pinAge?: number;
}

export interface Receipt extends Base {
  type: AppMessageType.Receipt;
  /** The message id being acknowledged. */
  ackedId: number;
}

export interface HarvestShare extends Base, Placement {
  type: AppMessageType.HarvestShare;
  species: string;
  sex?: HarvestSex;
  note?: string;
  /**
   * What the harvest says of where (LOCATION_SHARE_CODES), as a CheckIn's `share`: zone (the
   * club's Zone only default) carries only mode, property and zone, never `pin` or `standId`.
   * Absent: exact (an app before this field, and every share under Exact, today too: so absent
   * keeps meaning exact). A value this build doesn't know reads as zone, never as exact.
   */
  share?: LocationShareCode;
}

export interface StandListVersion extends Base {
  type: AppMessageType.StandListVersion;
  version: number;
  /** The club's location policy (LOCATION_SHARE_CODES), so a phone offline learns a change. */
  policy?: LocationShareCode;
}

/**
 * A hunter sharing zone only, while checked in: the property and zone they are in now (both
 * absent: off the property). Sent when that changes (after the dwell rule) and as a keep-alive.
 * No ack and no Receipt, like a position; the latest by `time` wins.
 */
export interface ZonePresence extends Base, ZonePlace {
  type: AppMessageType.ZonePresence;
}

export interface OverdueAlert extends Base, Placement {
  type: AppMessageType.OverdueAlert;
  /** Node number of the member who is overdue. */
  subject: number;
  checkInId?: number;
}

/**
 * A pin, line or area one hunter sends another in a direct message (sent to one node, like a
 * direct text). It lives in that conversation on both phones only: never a club stand, zone
 * or property line. `points` are WGS84 degrees, carried at SHARED_SHAPE_PRECISION_DEG; an
 * zone's ring is not closed on the wire (no repeated first point).
 */
export interface SharedShape extends Base {
  type: AppMessageType.SharedShape;
  shape: SharedShapeKind;
  label?: string;
  points: readonly LatLon[];
}

/**
 * A hunter's answer to someone else's Ask for a Hand: coming, or can't come. Sent to the whole
 * party or club (everyone sees who is coming); a changed answer is a new message, and the latest
 * from a person wins (`time`, then the order heard).
 */
export interface HelpReply extends Base {
  type: AppMessageType.HelpReply;
  /** Node number of the hunter who asked for a hand. */
  subject: number;
  /** The HelpRequest's message id. */
  ackedId: number;
  answer: HelpAnswer;
}

/** The hunter who asked for a hand is OK now, or has stopped asking: the request is over. */
export interface HelpEnded extends Base {
  type: AppMessageType.HelpEnded;
  /** The HelpRequest's message id. */
  ackedId: number;
}

export type AppMessage =
  | CheckIn
  | CheckOut
  | HelpRequest
  | Receipt
  | HarvestShare
  | StandListVersion
  | OverdueAlert
  | SharedShape
  | HelpReply
  | HelpEnded
  | ZonePresence;

/** The keys of each member of a union, together. */
type KeysOfEach<T> = T extends unknown ? keyof T : never;
/** Every property any app message can carry (except `type`). */
type FieldName = Exclude<KeysOfEach<AppMessage>, 'type'>;

// ---- Field table ----

type FieldSpec =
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

function packPoints(name: string, value: unknown): Uint8Array {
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

function unpackPoints(name: string, bytes: Uint8Array): LatLon[] {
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

const COMMON_FIELDS: readonly FieldName[] = ['id', 'sender', 'time'];
const COMMON_REQUIRED: readonly FieldName[] = ['id', 'sender'];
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

// ---- Errors ----

export type AppCodecErrorCode =
  | 'too-short'
  | 'unsupported-version'
  | 'unknown-type'
  | 'malformed'
  | 'missing-field'
  | 'invalid-field'
  | 'too-large';

export class AppCodecError extends Error {
  constructor(
    readonly code: AppCodecErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'AppCodecError';
  }
}

function schemaFor(type: number): AppMessageSchema {
  const schema = APP_MESSAGE_SCHEMAS[type as AppMessageType];
  if (!schema) throw new AppCodecError('unknown-type', 'Unknown app message type');
  return schema;
}

const isUint32 = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= UINT32_MAX;

function invalid(name: string, why: string): never {
  throw new AppCodecError('invalid-field', `${name} ${why}`);
}

const toE7 = (name: string, p: LatLon | undefined, axis: keyof LatLon): number =>
  Math.round(degrees(name, p, axis) * 1e7);

// ---- Generic encoder ----

/** Writes one field; returns false when the value is "absent" (nothing written). */
function writeField(w: BinaryWriter, name: FieldName, spec: FieldSpec, value: unknown): boolean {
  if (value === undefined) return false;
  switch (spec.kind) {
    case 'fixed32':
      if (!isUint32(value) || (spec.nonZero && value === 0))
        invalid(name, 'must be a non-zero uint32');
      w.tag(spec.no, WireType.Bit32).fixed32(value);
      return true;
    case 'varint':
      if (!isUint32(value)) invalid(name, 'must be a uint32');
      if (spec.omitZero && value === 0) return false;
      w.tag(spec.no, WireType.Varint).uint32(value);
      return true;
    case 'enum':
      if (typeof value !== 'number' || !spec.values.includes(value))
        invalid(name, 'is not a known value');
      if (value === spec.omitValue) return false;
      w.tag(spec.no, WireType.Varint).uint32(value);
      return true;
    case 'string':
      if (typeof value !== 'string') invalid(name, 'must be a string');
      if (value === '') return false;
      w.tag(spec.no, WireType.LengthDelimited).bytes(encodeUtf8(value));
      return true;
    case 'latlon': {
      const p = value as LatLon;
      w.tag(spec.latNo, WireType.Bit32).sfixed32(toE7(name, p, 'lat'));
      w.tag(spec.lonNo, WireType.Bit32).sfixed32(toE7(name, p, 'lon'));
      return true;
    }
    case 'points': {
      const packed = packPoints(name, value);
      if (packed.length === 0) return false;
      w.tag(spec.no, WireType.LengthDelimited).bytes(packed);
      return true;
    }
  }
}

/**
 * Encodes an app message. Throws AppCodecError if a field is invalid or
 * missing, or the result is over the 200-byte hard cap. Use
 * `isWithinBudget` to check the spec's per-type budget.
 */
export function encodeAppMessage(msg: AppMessage): Uint8Array {
  const schema = schemaFor(msg.type);
  const required = new Set([...COMMON_REQUIRED, ...schema.required]);
  const values = msg as unknown as Record<FieldName, unknown>;
  const w = new BinaryWriter();
  for (const name of [...COMMON_FIELDS, ...schema.fields]) {
    const written = writeField(w, name, FIELDS[name], values[name]);
    if (!written && required.has(name)) {
      throw new AppCodecError('missing-field', `${AppMessageType[msg.type]} needs ${name}`);
    }
  }
  const body = w.finish();
  const out = new Uint8Array(2 + body.length);
  out[0] = APP_PROTOCOL_VERSION;
  out[1] = msg.type;
  out.set(body, 2);
  if (out.length > MAX_APP_PAYLOAD_BYTES) {
    throw new AppCodecError(
      'too-large',
      `Encoded ${out.length} bytes; max ${MAX_APP_PAYLOAD_BYTES}`,
    );
  }
  return out;
}

/** True if an encoded payload of this type is under the spec's size budget. */
export function isWithinBudget(type: AppMessageType, encoded: Uint8Array): boolean {
  const schema = APP_MESSAGE_SCHEMAS[type];
  return schema !== undefined && encoded.length < schema.budget;
}

// ---- Generic decoder ----

type Reader = {
  wire: WireType;
  name: FieldName;
  read: (r: BinaryReader, out: Record<string, unknown>) => void;
};

/** Field-number → reader for one message type, built from the tables. */
function readersFor(schema: AppMessageSchema): Map<number, Reader> {
  const readers = new Map<number, Reader>();
  for (const name of [...COMMON_FIELDS, ...schema.fields]) {
    const spec = FIELDS[name];
    switch (spec.kind) {
      case 'fixed32':
        readers.set(spec.no, {
          wire: WireType.Bit32,
          name,
          read: (r, out) => {
            const v = r.fixed32();
            if (v !== 0 || !spec.nonZero) out[name] = v;
          },
        });
        break;
      case 'varint':
        readers.set(spec.no, {
          wire: WireType.Varint,
          name,
          read: (r, out) => {
            const v = r.uint32();
            if (v !== 0 || !spec.omitZero) out[name] = v;
          },
        });
        break;
      case 'enum':
        readers.set(spec.no, {
          wire: WireType.Varint,
          name,
          read: (r, out) => {
            const raw = r.uint32();
            // From a newer app: read as absent (or `unknownAs`), never a reason to drop it.
            const v = spec.values.includes(raw) ? raw : spec.unknownAs;
            if (v !== undefined && v !== spec.omitValue) out[name] = v;
            else delete out[name];
          },
        });
        break;
      case 'string':
        readers.set(spec.no, {
          wire: WireType.LengthDelimited,
          name,
          read: (r, out) => {
            const v = r.string();
            if (v !== '') out[name] = v;
          },
        });
        break;
      case 'latlon': {
        const part =
          (key: 'lat' | 'lon'): Reader['read'] =>
          (r, out) => {
            const pin = (out[name] ??= {}) as Partial<LatLon>;
            pin[key] = r.sfixed32() / 1e7;
          };
        readers.set(spec.latNo, { wire: WireType.Bit32, name, read: part('lat') });
        readers.set(spec.lonNo, { wire: WireType.Bit32, name, read: part('lon') });
        break;
      }
      case 'points':
        readers.set(spec.no, {
          wire: WireType.LengthDelimited,
          name,
          read: (r, out) => {
            const points = unpackPoints(name, r.bytes());
            if (points.length) out[name] = points;
          },
        });
        break;
    }
  }
  return readers;
}

const READERS = new Map(
  Object.entries(APP_MESSAGE_SCHEMAS).map(([t, s]) => [Number(t), readersFor(s)]),
);

/**
 * Decodes an app-port payload. Throws AppCodecError on anything invalid. Forward compatible: an
 * unknown field is skipped and an unknown enum value reads as absent (see FieldSpec `enum`), so
 * only a required field a newer app filled with a value we can't read (a CheckIn's mode, a
 * shape's kind, a HelpReply's answer) drops the message. A HelpRequest has no required field.
 */
export function decodeAppMessage(bytes: Uint8Array): AppMessage {
  if (bytes.length < 2) throw new AppCodecError('too-short', 'Payload too short');
  if (bytes.length > MAX_APP_PAYLOAD_BYTES) {
    throw new AppCodecError('too-large', `Payload over ${MAX_APP_PAYLOAD_BYTES} bytes`);
  }
  if (bytes[0] !== APP_PROTOCOL_VERSION) {
    throw new AppCodecError('unsupported-version', 'Unsupported app protocol version');
  }
  const type = bytes[1]!;
  const schema = schemaFor(type);
  const readers = READERS.get(type)!;

  const out: Record<string, unknown> = { type };
  const r = new BinaryReader(bytes.subarray(2));
  try {
    while (r.pos < r.len) {
      const [no, wire] = r.tag();
      const reader = readers.get(no);
      if (!reader) {
        r.skip(wire, no); // From a newer app version, or not used by this type.
        continue;
      }
      if (wire !== reader.wire)
        throw new AppCodecError('malformed', `Field ${no} has wrong wire type`);
      reader.read(r, out);
    }
  } catch (e) {
    if (e instanceof AppCodecError) throw e;
    throw new AppCodecError('malformed', 'Malformed app message body');
  }

  // A pin with a part missing or off the globe is dropped (the encoder never writes one), and the
  // message kept: an Ask for a Hand is never lost over its pin.
  if (out.pin && !isLatLon(out.pin as Partial<LatLon>)) delete out.pin;
  // Zone only (said, or a share value this build doesn't know): never a pin or a stand.
  if (out.share === LOCATION_SHARE_CODES.zone) {
    delete out.pin;
    delete out.standId;
  }
  for (const name of [...COMMON_REQUIRED, ...schema.required]) {
    if (out[name] === undefined) {
      throw new AppCodecError('missing-field', `${AppMessageType[type]} needs ${name}`);
    }
  }
  return out as unknown as AppMessage;
}

/** Like decodeAppMessage but returns undefined instead of throwing. */
export function tryDecodeAppMessage(bytes: Uint8Array): AppMessage | undefined {
  try {
    return decodeAppMessage(bytes);
  } catch {
    return undefined;
  }
}

/**
 * True when `msg` can go on the air as it is (encodeAppMessage would not throw): for a message
 * read back from the phone's storage, which an older build or a damaged row may have left unfit.
 */
export function isEncodable(msg: AppMessage): boolean {
  try {
    encodeAppMessage(msg);
    return true;
  } catch {
    return false;
  }
}

/** De-duplication key for an app message: sender plus message id. */
export const appMessageKey = (m: Pick<AppMessage, 'sender' | 'id'>): string =>
  `${m.sender >>> 0}:${m.id >>> 0}`;
