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
import { encodeUtf8 } from '../runtime';
import { READERS } from './appReaders';
import { LOCATION_SHARE_CODES } from '../domain';
import {
  APP_PROTOCOL_VERSION,
  AppCodecError,
  AppMessageType,
  MAX_APP_PAYLOAD_BYTES,
  type AppMessage,
  type LatLon,
} from './appMessages';
import {
  APP_MESSAGE_SCHEMAS,
  COMMON_FIELDS,
  COMMON_REQUIRED,
  FIELDS,
  invalid,
  isLatLon,
  isUint32,
  packPoints,
  schemaFor,
  toE7,
  type FieldName,
  type FieldSpec,
} from './appSchema';

export * from './appMessages';
export {
  APP_MESSAGE_BUDGETS,
  APP_MESSAGE_SCHEMAS,
  FIELDS,
  SHARED_SHAPE_LIMITS,
  SHARED_SHAPE_PRECISION_DEG,
  isLatLon,
  varintSize,
  type AppMessageSchema,
} from './appSchema';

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
  if (out.pin && !isLatLon(out.pin)) delete out.pin;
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
