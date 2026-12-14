/**
 * The app message decoder's field readers (appPort.ts), built once per message type from the wire
 * format tables (appSchema.ts).
 */
import { BinaryReader, WireType } from '@bufbuild/protobuf/wire';
import type { LatLon } from './appMessages';
import {
  APP_MESSAGE_SCHEMAS,
  COMMON_FIELDS,
  FIELDS,
  unpackPoints,
  type AppMessageSchema,
  type FieldName,
  type FieldSpec,
} from './appSchema';

export type Reader = {
  wire: WireType;
  name: FieldName;
  read: (r: BinaryReader, out: Record<string, unknown>) => void;
};

/** Field-number → reader for one message type, built from the tables. */
function readersFor(schema: AppMessageSchema): Map<number, Reader> {
  const readers = new Map<number, Reader>();
  for (const name of [...COMMON_FIELDS, ...schema.fields]) {
    for (const [no, reader] of fieldReaders(name, FIELDS[name])) readers.set(no, reader);
  }
  return readers;
}

/** The readers of one field, by field number (a pin is two). */
function fieldReaders(name: FieldName, spec: FieldSpec): [number, Reader][] {
  const one = (no: number, wire: WireType, read: Reader['read']): [number, Reader][] => [
    [no, { wire, name, read }],
  ];
  switch (spec.kind) {
    case 'fixed32':
      return one(spec.no, WireType.Bit32, (r, out) => {
        const v = r.fixed32();
        if (v !== 0 || !spec.nonZero) out[name] = v;
      });
    case 'varint':
      return one(spec.no, WireType.Varint, (r, out) => {
        const v = r.uint32();
        if (v !== 0 || !spec.omitZero) out[name] = v;
      });
    case 'enum':
      return [[spec.no, enumReader(name, spec)]];
    case 'string':
      return one(spec.no, WireType.LengthDelimited, (r, out) => {
        const v = r.string();
        if (v !== '') out[name] = v;
      });
    case 'latlon':
      return latlonReaders(name, spec);
    case 'points':
      return [[spec.no, pointsReader(name)]];
  }
}

function enumReader(name: FieldName, spec: Extract<FieldSpec, { kind: 'enum' }>): Reader {
  return {
    wire: WireType.Varint,
    name,
    read: (r, out) => {
      const raw = r.uint32();
      // From a newer app: read as absent (or `unknownAs`), never a reason to drop it.
      const v = spec.values.includes(raw) ? raw : spec.unknownAs;
      if (v !== undefined && v !== spec.omitValue) out[name] = v;
      else delete out[name];
    },
  };
}

function latlonReaders(
  name: FieldName,
  spec: Extract<FieldSpec, { kind: 'latlon' }>,
): [number, Reader][] {
  const part =
    (key: 'lat' | 'lon'): Reader['read'] =>
    (r, out) => {
      const pin = (out[name] ??= {}) as Partial<LatLon>;
      pin[key] = r.sfixed32() / 1e7;
    };
  return [
    [spec.latNo, { wire: WireType.Bit32, name, read: part('lat') }],
    [spec.lonNo, { wire: WireType.Bit32, name, read: part('lon') }],
  ];
}

function pointsReader(name: FieldName): Reader {
  return {
    wire: WireType.LengthDelimited,
    name,
    read: (r, out) => {
      const points = unpackPoints(name, r.bytes());
      if (points.length) out[name] = points;
    },
  };
}

export const READERS = new Map(
  Object.entries(APP_MESSAGE_SCHEMAS).map(([t, s]) => [Number(t), readersFor(s)]),
);
