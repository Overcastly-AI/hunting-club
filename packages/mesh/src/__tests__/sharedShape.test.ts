import {
  AppCodecError,
  AppMessageType,
  APP_MESSAGE_SCHEMAS,
  APP_PROTOCOL_VERSION,
  FIELDS,
  MAX_APP_PAYLOAD_BYTES,
  SHARED_SHAPE_LIMITS,
  SHARED_SHAPE_PRECISION_DEG,
  SharedShapeKind,
  decodeAppMessage,
  encodeAppMessage,
  isWithinBudget,
  varintSize,
  type LatLon,
  type SharedShape,
} from '../codec/appPort';
import { SHARED_SHAPE_KIND_BY_KEY, SHARED_SHAPE_KIND_KEYS, enumValues } from '../domain';
import { SHARED_SHAPE_MIN_POINTS, sharedShapeMaxPoints, sharedShapeProblem } from '../sharedShape';
import { seededRandom } from '../testing/seededRandom';

const MAX_U32 = 0xffffffff;
const { maxPoints, maxSpanDeg, labelMaxBytes } = SHARED_SHAPE_LIMITS;

/** A creek-bottom drag route near Brainerd, MN. */
const ROUTE: LatLon[] = [
  { lat: 46.35812, lon: -94.20031 },
  { lat: 46.35907, lon: -94.19876 },
  { lat: 46.36044, lon: -94.19802 },
];

const shape = (over: Partial<SharedShape> = {}): SharedShape => ({
  type: AppMessageType.SharedShape,
  id: 0x1234abcd,
  sender: 0x2000,
  time: 1_764_150_000,
  shape: SharedShapeKind.Line,
  points: ROUTE,
  ...over,
});

/**
 * The biggest shape the limits allow: every header field at its widest, the longest label, the
 * first point at the far corner of the globe, then each point a whole `maxSpanDeg` from the one
 * before on both axes (zig-zagging, so the shape stays inside the span).
 */
function worstCase(points = maxPoints): SharedShape {
  const corner = { lat: -90 + maxSpanDeg, lon: -180 + maxSpanDeg };
  return {
    type: AppMessageType.SharedShape,
    id: MAX_U32,
    sender: MAX_U32,
    time: MAX_U32,
    shape: SharedShapeKind.Line,
    label: 'x'.repeat(labelMaxBytes),
    points: Array.from({ length: points }, (_, i) =>
      i % 2 === 0 ? corner : { lat: corner.lat - maxSpanDeg, lon: corner.lon - maxSpanDeg },
    ),
  };
}

describe('shared shape wire format', () => {
  it('has frozen kind codes and database keys', () => {
    expect(enumValues(SharedShapeKind)).toEqual([1, 2, 3]);
    expect(SHARED_SHAPE_KIND_KEYS).toEqual({ 1: 'pin', 2: 'line', 3: 'area' });
    for (const k of enumValues(SharedShapeKind))
      expect(SHARED_SHAPE_KIND_BY_KEY[SHARED_SHAPE_KIND_KEYS[k as SharedShapeKind]]).toBe(k);
    expect(AppMessageType.SharedShape).toBe(8);
    expect(FIELDS.shape).toMatchObject({ no: 16 });
    expect(FIELDS.label).toMatchObject({ no: 17 });
    expect(FIELDS.points).toMatchObject({ no: 18 });
  });

  it.each([
    ['pin', SharedShapeKind.Pin, ROUTE.slice(0, 1), 'Blood trail'],
    ['line', SharedShapeKind.Line, ROUTE, 'Drag out this way'],
    ['area', SharedShapeKind.Area, ROUTE, undefined],
  ])('round-trips a %s within half the precision', (_name, kind, points, label) => {
    const msg = shape({ shape: kind, points, ...(label ? { label } : {}) });
    const bytes = encodeAppMessage(msg);
    expect(bytes[0]).toBe(APP_PROTOCOL_VERSION);
    expect(bytes[1]).toBe(AppMessageType.SharedShape);
    const back = decodeAppMessage(bytes) as SharedShape;
    expect({ ...back, points: [] }).toEqual({ ...msg, points: [] });
    expect(back.points).toHaveLength(points.length);
    back.points.forEach((p, i) => {
      expect(Math.abs(p.lat - points[i]!.lat)).toBeLessThanOrEqual(SHARED_SHAPE_PRECISION_DEG / 2);
      expect(Math.abs(p.lon - points[i]!.lon)).toBeLessThanOrEqual(SHARED_SHAPE_PRECISION_DEG / 2);
    });
  });

  it('never drifts: each point is rounded on its own, not summed from rounded steps', () => {
    const random = seededRandom(7);
    const points = Array.from({ length: maxPoints }, () => {
      const [a, b] = random(2);
      return { lat: 46.3 + (a! / 255) * 0.07, lon: -94.2 + (b! / 255) * 0.07 };
    });
    const back = decodeAppMessage(encodeAppMessage(shape({ points }))) as SharedShape;
    back.points.forEach((p, i) => {
      expect(Math.abs(p.lat - points[i]!.lat)).toBeLessThanOrEqual(SHARED_SHAPE_PRECISION_DEG / 2);
      expect(Math.abs(p.lon - points[i]!.lon)).toBeLessThanOrEqual(SHARED_SHAPE_PRECISION_DEG / 2);
    });
  });
});

describe('shared shape wire format', () => {
  it('is compact: a three-point line with no label is 40 bytes', () => {
    const size = encodeAppMessage(shape()).length;
    // Version and type 2, id 5, sender 5, time 6, kind 3, points 3 + 8 + 2 * 4.
    expect(size).toBe(40);
  });

  it('computes the real max points from the wire layout, and the worst case fits one packet', () => {
    expect(maxPoints).toBe(35);
    const bytes = encodeAppMessage(worstCase());
    expect(bytes.length).toBe(SHARED_SHAPE_LIMITS.worstCaseBytes);
    expect(bytes.length).toBeLessThan(APP_MESSAGE_SCHEMAS[AppMessageType.SharedShape].budget);
    expect(isWithinBudget(AppMessageType.SharedShape, bytes)).toBe(true);
    expect(sharedShapeProblem(worstCase())).toBeNull();
  });

  it('one more point than the max no longer fits under the cap in the worst case', () => {
    const over = worstCase(maxPoints + 1);
    expect(sharedShapeProblem(over)).toBe('tooManyPoints');
    let size: number;
    try {
      size = encodeAppMessage(over).length;
    } catch (e) {
      expect(e).toBeInstanceOf(AppCodecError);
      return;
    }
    expect(size).toBeGreaterThanOrEqual(MAX_APP_PAYLOAD_BYTES - 1);
  });

  it('keeps each step between points to a 2-byte varint inside the span', () => {
    expect(varintSize(0)).toBe(1);
    expect(varintSize(127)).toBe(1);
    expect(varintSize(128)).toBe(2);
    expect(varintSize(16383)).toBe(2);
    expect(varintSize(16384)).toBe(3);
    expect(varintSize(MAX_U32)).toBe(5);
    expect(Math.round(maxSpanDeg / SHARED_SHAPE_PRECISION_DEG) * 2 + 2).toBeLessThan(16384);
  });
});

describe('shared shape wire format', () => {
  describe('decoder', () => {
    const body = (points: number[]) => {
      const bytes = encodeAppMessage(shape({ points: ROUTE.slice(0, 1) }));
      // Replace the packed points (the last field) with hand-made sint32 varints.
      const start = bytes.length - 3 - 8;
      const head = [...bytes.subarray(0, start), 0x92, 0x01]; // Field 18, length-delimited.
      const packed = points.map((n) => ((n << 1) ^ (n >> 31)) >>> 0);
      const out: number[] = [...head, 0];
      for (let v of packed) {
        while (v >= 0x80) {
          out.push((v & 0x7f) | 0x80);
          v >>>= 7;
        }
        out.push(v);
      }
      out[head.length] = out.length - head.length - 1;
      return new Uint8Array(out);
    };

    it('reads hand-made packed points', () => {
      const back = decodeAppMessage(body([4635812, -9420031, 95, 155])) as SharedShape;
      expect(back.points).toEqual([
        { lat: 46.35812, lon: -94.20031 },
        { lat: 46.35907, lon: -94.19876 },
      ]);
    });

    it('rejects a point with no longitude and points off the globe', () => {
      expect(() => decodeAppMessage(body([4635812]))).toThrow(AppCodecError);
      expect(() => decodeAppMessage(body([9000001, 0]))).toThrow(AppCodecError);
    });

    it('needs the kind and at least one point', () => {
      expect(() => encodeAppMessage(shape({ points: [] }))).toThrow(/needs points/);
      const noKind = { ...shape() } as Partial<SharedShape>;
      delete noKind.shape;
      expect(() => encodeAppMessage(noKind as SharedShape)).toThrow(/needs shape/);
    });

    it('rejects coordinates off the globe on encode', () => {
      expect(() => encodeAppMessage(shape({ points: [{ lat: 91, lon: 0 }] }))).toThrow(
        AppCodecError,
      );
    });
  });
});

describe('sharedShapeProblem (the shared rule)', () => {
  it('takes one pin, two or more line ends, three or more area corners', () => {
    expect(SHARED_SHAPE_MIN_POINTS).toEqual({ 1: 1, 2: 2, 3: 3 });
    expect(sharedShapeMaxPoints(SharedShapeKind.Pin)).toBe(1);
    expect(sharedShapeMaxPoints(SharedShapeKind.Area)).toBe(maxPoints);
    expect(sharedShapeProblem({ shape: SharedShapeKind.Pin, points: ROUTE.slice(0, 1) })).toBe(
      null,
    );
    expect(sharedShapeProblem({ shape: SharedShapeKind.Pin, points: ROUTE })).toBe('tooManyPoints');
    expect(sharedShapeProblem({ shape: SharedShapeKind.Line, points: ROUTE.slice(0, 1) })).toBe(
      'tooFewPoints',
    );
    expect(sharedShapeProblem({ shape: SharedShapeKind.Area, points: ROUTE.slice(0, 2) })).toBe(
      'tooFewPoints',
    );
    expect(sharedShapeProblem({ shape: SharedShapeKind.Area, points: ROUTE })).toBeNull();
  });

  it('refuses an area whose sides cross (the club editors’ rule)', () => {
    const bowtie = [
      { lat: 46.35, lon: -94.2 },
      { lat: 46.36, lon: -94.19 },
      { lat: 46.36, lon: -94.2 },
      { lat: 46.35, lon: -94.19 },
    ];
    expect(sharedShapeProblem({ shape: SharedShapeKind.Area, points: bowtie })).toBe('crosses');
    // A line may cross itself: a track doubles back.
    expect(sharedShapeProblem({ shape: SharedShapeKind.Line, points: bowtie })).toBeNull();
  });
});

describe('sharedShapeProblem (the shared rule)', () => {
  it('refuses a shape wider than the span, off the globe, or with a long label', () => {
    const wide = [ROUTE[0]!, { lat: ROUTE[0]!.lat, lon: ROUTE[0]!.lon + maxSpanDeg + 0.001 }];
    expect(sharedShapeProblem({ shape: SharedShapeKind.Line, points: wide })).toBe('tooBig');
    expect(sharedShapeProblem({ shape: SharedShapeKind.Pin, points: [{ lat: 95, lon: 0 }] })).toBe(
      'outOfRange',
    );
    expect(
      sharedShapeProblem({
        shape: SharedShapeKind.Pin,
        points: ROUTE.slice(0, 1),
        label: 'é'.repeat(labelMaxBytes / 2 + 1),
      }),
    ).toBe('labelTooLong');
    expect(
      sharedShapeProblem({
        shape: SharedShapeKind.Pin,
        points: ROUTE.slice(0, 1),
        label: 'x'.repeat(labelMaxBytes),
      }),
    ).toBeNull();
  });
});
