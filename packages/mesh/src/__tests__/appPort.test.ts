import {
  APP_MESSAGE_BUDGETS,
  APP_MESSAGE_SCHEMAS,
  FIELDS,
  APP_PROTOCOL_VERSION,
  AppCodecError,
  AppMessageType,
  CheckInMode,
  HARVEST_SEX_CODES,
  HelpAnswer,
  LOCATION_SHARE_CODES,
  MAX_APP_PAYLOAD_BYTES,
  appMessageKey,
  decodeAppMessage,
  encodeAppMessage,
  isEncodable,
  isWithinBudget,
  tryDecodeAppMessage,
  type AppMessage,
} from '../codec/appPort';
import { BinaryReader, BinaryWriter, WireType } from '@bufbuild/protobuf/wire';
import { DERIVED_MESH_IDS, derivedMeshId } from '@huntclub/shared';
import { seededRandom } from '../testing/seededRandom';

const MAX_U32 = 0xffffffff;
// Worst-case header values: biggest varint timestamp, all-ones ids.
const base = { id: MAX_U32, sender: MAX_U32, time: MAX_U32 };
const pin = { lat: -89.9999999, lon: -179.9999999 };

/** Realistic worst cases for each type, used for round-trip and budget checks. */
const worstCases: AppMessage[] = [
  {
    ...base,
    type: AppMessageType.CheckIn,
    mode: CheckInMode.Stand,
    standId: MAX_U32,
    zoneId: MAX_U32,
  },
  { ...base, type: AppMessageType.CheckIn, mode: CheckInMode.Spot, pin },
  { ...base, type: AppMessageType.CheckIn, mode: CheckInMode.Spot, pin, until: MAX_U32 },
  // Sharing exact (Milestone 17): as before, plus `share`.
  {
    ...base,
    type: AppMessageType.CheckIn,
    mode: CheckInMode.Spot,
    pin,
    until: MAX_U32,
    share: LOCATION_SHARE_CODES.exact,
  },
  {
    ...base,
    type: AppMessageType.CheckIn,
    mode: CheckInMode.Stand,
    standId: MAX_U32,
    zoneId: MAX_U32,
    share: LOCATION_SHARE_CODES.exact,
  },
  { ...base, type: AppMessageType.CheckIn, mode: CheckInMode.Zone, zoneId: MAX_U32 },
  { ...base, type: AppMessageType.CheckIn, mode: CheckInMode.Moving, pin },
  { ...base, type: AppMessageType.CheckOut, checkInId: MAX_U32 },
  {
    ...base,
    type: AppMessageType.HelpRequest,
    mode: CheckInMode.Stand,
    standId: MAX_U32,
    pin,
    note: 'Hurt ankle, creek',
    // An hour-old fix (a radio record nothing refreshed): its age costs a note 4 bytes.
    pinAge: 3_600,
  },
  // From a hunter sharing zone only: their mode, property and zone, beside the exact pin.
  {
    ...base,
    type: AppMessageType.HelpRequest,
    mode: CheckInMode.Moving,
    propertyId: MAX_U32,
    zoneId: MAX_U32,
    pin,
    note: 'Hurt ankle',
  },
  { ...base, type: AppMessageType.Receipt, ackedId: MAX_U32, time: undefined },
  {
    ...base,
    type: AppMessageType.HarvestShare,
    species: 'White-tailed deer',
    sex: HARVEST_SEX_CODES.male,
    mode: CheckInMode.Stand,
    standId: 1000,
    pin,
    note: '8 point, need a drag',
  },
  // Zone only: the zone and `share`, never a pin or a stand.
  {
    ...base,
    type: AppMessageType.HarvestShare,
    species: 'White-tailed deer',
    sex: HARVEST_SEX_CODES.male,
    mode: CheckInMode.Stand,
    propertyId: MAX_U32,
    zoneId: MAX_U32,
    note: '8 point',
    share: LOCATION_SHARE_CODES.zone,
  },
  { ...base, type: AppMessageType.StandListVersion, version: MAX_U32 },
  {
    ...base,
    type: AppMessageType.StandListVersion,
    version: MAX_U32,
    policy: LOCATION_SHARE_CODES.zone,
  },
  // Spec worst case: 2 + 5 + 5 + 6 + 7 (a 2-byte tag and a derived property id) + 6 = 31 bytes.
  { ...base, type: AppMessageType.ZonePresence, propertyId: MAX_U32, zoneId: MAX_U32 },
  { ...base, type: AppMessageType.ZonePresence, propertyId: 3 },
  // Off the property: neither id.
  { ...base, type: AppMessageType.ZonePresence },
  {
    ...base,
    type: AppMessageType.OverdueAlert,
    subject: MAX_U32,
    checkInId: MAX_U32,
    pin,
  },
  {
    ...base,
    type: AppMessageType.OverdueAlert,
    subject: MAX_U32,
    mode: CheckInMode.Stand,
    standId: MAX_U32,
    zoneId: 70000,
  },
  // A zone-only hunter overdue: their last property and zone (counted ids), never a point.
  {
    ...base,
    type: AppMessageType.OverdueAlert,
    subject: MAX_U32,
    checkInId: MAX_U32,
    mode: CheckInMode.Moving,
    propertyId: 16_383,
    zoneId: 16_383,
  },
  {
    ...base,
    type: AppMessageType.HelpReply,
    subject: MAX_U32,
    ackedId: MAX_U32,
    answer: HelpAnswer.CantCome,
  },
  { ...base, type: AppMessageType.HelpEnded, ackedId: MAX_U32 },
];

/** `msg` as a newer app would send it: enum `field` added last with a `value` we don't know. */
function withUnknownEnum(msg: AppMessage, field: 'share' | 'policy' | 'mode', value: number) {
  const extra = new BinaryWriter()
    .tag((FIELDS[field] as { no: number }).no, WireType.Varint)
    .uint32(value)
    .finish();
  return Uint8Array.from([...encodeAppMessage(msg), ...extra]);
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

describe('app-port codec', () => {
  it.each(worstCases.map((m) => [AppMessageType[m.type], m] as const))(
    'round-trips %s',
    (_name, msg) => {
      const bytes = encodeAppMessage(msg);
      expect(bytes[0]).toBe(APP_PROTOCOL_VERSION);
      expect(bytes[1]).toBe(msg.type);
      const back = decodeAppMessage(bytes);
      const expected = stripUndefined(msg) as AppMessage & { pin?: { lat: number; lon: number } };
      if (expected.pin) {
        const got = back as typeof expected;
        expect(got.pin!.lat).toBeCloseTo(expected.pin.lat, 7);
        expect(got.pin!.lon).toBeCloseTo(expected.pin.lon, 7);
        expect({ ...got, pin: undefined }).toEqual({ ...expected, pin: undefined });
      } else {
        expect(back).toEqual(expected);
      }
    },
  );

  it.each(worstCases.map((m) => [AppMessageType[m.type], m] as const))(
    '%s worst case fits the spec budget',
    (_name, msg) => {
      const size = encodeAppMessage(msg).length;
      expect(size).toBeLessThan(APP_MESSAGE_BUDGETS[msg.type]);
      expect(isWithinBudget(msg.type, encodeAppMessage(msg))).toBe(true);
      expect(size).toBeLessThanOrEqual(MAX_APP_PAYLOAD_BYTES);
    },
  );

  it('carries a stand or zone made offline by its derived mesh id, in budget (shared rule)', () => {
    const standId = derivedMeshId('00000000-0000-4000-8000-00000000beef');
    const zoneId = DERIVED_MESH_IDS.max;
    const msg: AppMessage = {
      ...base,
      type: AppMessageType.CheckIn,
      mode: CheckInMode.Stand,
      standId,
      zoneId,
    };
    const bytes = encodeAppMessage(msg);
    expect(decodeAppMessage(bytes)).toMatchObject({ standId, zoneId });
    expect(isWithinBudget(AppMessageType.CheckIn, bytes)).toBe(true);
  });

  it("reads an old app's In an area CheckIn as In a zone: the zone is wire field 6, mode code 2", () => {
    // Bytes as an app from before zones wrote them (areaId in field 6): never re-encoded here.
    const old = Uint8Array.from([
      APP_PROTOCOL_VERSION,
      AppMessageType.CheckIn,
      0x0d,
      0x01,
      0x00,
      0x00,
      0x00, // 1 id (fixed32) = 1
      0x15,
      0x02,
      0x00,
      0x00,
      0x00, // 2 sender (fixed32) = 2
      0x20,
      0x02, // 4 mode (varint) = 2, In an area
      0x30,
      0x09, // 6 areaId (varint) = 9
    ]);
    expect(decodeAppMessage(old)).toEqual({
      type: AppMessageType.CheckIn,
      id: 1,
      sender: 2,
      mode: CheckInMode.Zone,
      zoneId: 9,
    });
    expect(FIELDS.zoneId).toEqual({ kind: 'varint', no: 6 });
    expect(CheckInMode.Zone).toBe(2);
    expect(encodeAppMessage(decodeAppMessage(old))).toEqual(old);
  });

  it('budgets match the spec table', () => {
    expect(APP_MESSAGE_BUDGETS).toEqual({
      [AppMessageType.CheckIn]: 40,
      [AppMessageType.CheckOut]: 40,
      [AppMessageType.HelpRequest]: 60,
      [AppMessageType.Receipt]: 20,
      [AppMessageType.HarvestShare]: 80,
      [AppMessageType.StandListVersion]: 32,
      [AppMessageType.OverdueAlert]: 40,
      // One packet, never fragmented (SHARED_SHAPE_LIMITS).
      [AppMessageType.SharedShape]: MAX_APP_PAYLOAD_BYTES,
      [AppMessageType.HelpReply]: 32,
      [AppMessageType.HelpEnded]: 24,
      [AppMessageType.ZonePresence]: 32,
    });
  });

  describe('zone only (Milestone 17)', () => {
    /** The biggest counted mesh id that still fits a 2-byte varint: a club's first 16,383 places. */
    const COUNTED = 16_383;
    const zoneOnly = (ids: { propertyId?: number; zoneId?: number }, until?: number) =>
      ({
        ...base,
        type: AppMessageType.CheckIn,
        mode: CheckInMode.Moving,
        ...ids,
        share: LOCATION_SHARE_CODES.zone,
        ...(until !== undefined ? { until } : {}),
      }) as AppMessage;

    it('the new fields keep their wire numbers, and zoneId is still field 6', () => {
      expect(FIELDS.propertyId).toEqual({ kind: 'varint', no: 20 });
      expect(FIELDS.share).toMatchObject({ kind: 'enum', no: 21 });
      expect(FIELDS.policy).toMatchObject({ kind: 'enum', no: 22 });
      expect(FIELDS.zoneId).toEqual({ kind: 'varint', no: 6 });
      expect(LOCATION_SHARE_CODES).toEqual({ exact: 1, zone: 2 });
      expect(AppMessageType.ZonePresence).toBe(11);
      expect(APP_PROTOCOL_VERSION).toBe(1);
    });

    it('a zone-only CheckIn with counted ids and an extension is about 36 bytes, in budget', () => {
      const bytes = encodeAppMessage(zoneOnly({ propertyId: COUNTED, zoneId: COUNTED }, MAX_U32));
      expect(bytes.length).toBe(36);
      expect(isWithinBudget(AppMessageType.CheckIn, bytes)).toBe(true);
      expect(decodeAppMessage(bytes)).toMatchObject({
        propertyId: COUNTED,
        zoneId: COUNTED,
        share: LOCATION_SHARE_CODES.zone,
      });
    });

    it('two derived ids and an extension stay within 48 bytes: over the soft budget, under the cap', () => {
      const ids = { propertyId: DERIVED_MESH_IDS.max, zoneId: DERIVED_MESH_IDS.max };
      const bytes = encodeAppMessage(zoneOnly(ids, MAX_U32));
      expect(bytes.length).toBe(42);
      expect(bytes.length).toBeLessThanOrEqual(48);
      expect(isWithinBudget(AppMessageType.CheckIn, bytes)).toBe(false);
      expect(bytes.length).toBeLessThanOrEqual(MAX_APP_PAYLOAD_BYTES);
      expect(decodeAppMessage(bytes)).toMatchObject(ids);
    });

    it("an older app reads a zone-only CheckIn's mode and zone and skips what it doesn't know", () => {
      const bytes = encodeAppMessage(zoneOnly({ propertyId: 4, zoneId: 9 }));
      // What an app from before Milestone 17 knew of a CheckIn: fields 1 to 15.
      const known = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 15]);
      const kept: number[] = [];
      const r = new BinaryReader(bytes.subarray(2));
      while (r.pos < r.len) {
        const [no, wire] = r.tag();
        if (known.has(no)) kept.push(no);
        r.skip(wire, no);
      }
      expect(kept).toEqual([1, 2, 3, 4, 6]);
    });

    it('a zone-only HarvestShare fits its budget, and an older app reads its species and zone', () => {
      const msg = {
        ...base,
        type: AppMessageType.HarvestShare,
        species: 'Turkey',
        mode: CheckInMode.Moving,
        propertyId: COUNTED,
        zoneId: COUNTED,
        share: LOCATION_SHARE_CODES.zone,
      } as const;
      const bytes = encodeAppMessage(msg);
      expect(isWithinBudget(AppMessageType.HarvestShare, bytes)).toBe(true);
      expect(decodeAppMessage(bytes)).toEqual(msg);
      // What an app before this change knew of a HarvestShare: everything but `share` (21).
      const known = new Set([1, 2, 3, 4, 5, 6, 7, 8, 12, 13, 14, 20]);
      const kept: number[] = [];
      const r = new BinaryReader(bytes.subarray(2));
      while (r.pos < r.len) {
        const [no, wire] = r.tag();
        if (known.has(no)) kept.push(no);
        r.skip(wire, no);
      }
      expect(kept).toEqual([1, 2, 3, 4, 20, 6, 13]);
    });

    it('a HarvestShare under Exact is byte for byte what it was: no `share`', () => {
      const bytes = encodeAppMessage({
        ...base,
        type: AppMessageType.HarvestShare,
        species: 'Deer',
        mode: CheckInMode.Spot,
        pin,
      });
      const r = new BinaryReader(bytes.subarray(2));
      const numbers: number[] = [];
      while (r.pos < r.len) {
        const [no, wire] = r.tag();
        numbers.push(no);
        r.skip(wire, no);
      }
      expect(numbers).not.toContain(21);
    });

    it('an unknown share or policy value is never written', () => {
      expect(() => encodeAppMessage({ ...zoneOnly({}), share: 3 } as never)).toThrow(AppCodecError);
      expect(() =>
        encodeAppMessage({
          ...base,
          type: AppMessageType.StandListVersion,
          version: 1,
          policy: 9,
        } as never),
      ).toThrow(AppCodecError);
    });

    it('an unknown policy reads as absent: the version is kept, the policy unchanged', () => {
      const msg: AppMessage = { ...base, type: AppMessageType.StandListVersion, version: 7 };
      expect(decodeAppMessage(withUnknownEnum(msg, 'policy', 9))).toEqual(msg);
    });

    it.each([
      ['CheckIn', { ...base, type: AppMessageType.CheckIn, mode: CheckInMode.Stand, standId: 7 }],
      [
        'HarvestShare',
        { ...base, type: AppMessageType.HarvestShare, species: 'Deer', mode: CheckInMode.Spot },
      ],
    ] as [string, AppMessage][])(
      'an unknown share on a %s never grants exact: zone only, no pin, no stand',
      (_name, msg) => {
        const sent = { ...msg, zoneId: 9, pin } as AppMessage;
        const heard = decodeAppMessage(withUnknownEnum(sent, 'share', 7));
        // Absent, the same message is exact: only the unknown value narrows it.
        expect(decodeAppMessage(encodeAppMessage(sent))).toMatchObject({ pin: expect.any(Object) });
        expect(heard).toMatchObject({ share: LOCATION_SHARE_CODES.zone, zoneId: 9 });
        expect(heard).not.toHaveProperty('pin');
        expect(heard).not.toHaveProperty('standId');
      },
    );

    it("an absent share stays exact (today's HarvestShare under Exact, and apps before it)", () => {
      const msg: AppMessage = {
        ...base,
        type: AppMessageType.HarvestShare,
        species: 'Deer',
        mode: CheckInMode.Stand,
        standId: 7,
        pin,
      };
      const heard = decodeAppMessage(encodeAppMessage(msg));
      expect(heard).not.toHaveProperty('share');
      expect(heard).toMatchObject({ standId: 7, pin: expect.any(Object) });
    });

    it('a zone-only message never carries a pin or a stand, even if one was sent', () => {
      const bytes = encodeAppMessage({ ...zoneOnly({ zoneId: 9 }), pin, standId: 4 } as AppMessage);
      const heard = decodeAppMessage(bytes);
      expect(heard).toMatchObject({ zoneId: 9, share: LOCATION_SHARE_CODES.zone });
      expect(heard).not.toHaveProperty('pin');
      expect(heard).not.toHaveProperty('standId');
    });

    it('an older app ignores a ZonePresence (unknown type), so it never breaks', () => {
      const bytes = encodeAppMessage({ ...base, type: AppMessageType.ZonePresence, zoneId: 3 });
      expect(bytes[1]).toBe(11);
      // Before Milestone 17 type 11 had no schema: the same as any unknown type today.
      const unknown = Uint8Array.from(bytes);
      unknown[1] = 99;
      expect(tryDecodeAppMessage(unknown)).toBeUndefined();
    });
  });

  describe('forward compatibility: an unknown enum value reads as absent', () => {
    it('an Ask for a Hand with a mode we do not know is kept, with its pin and note', () => {
      const ask: AppMessage = {
        ...base,
        type: AppMessageType.HelpRequest,
        standId: 7,
        pin,
        note: 'Hurt ankle',
      };
      const heard = decodeAppMessage(withUnknownEnum(ask, 'mode', 99));
      expect(heard).not.toHaveProperty('mode');
      expect(heard).toMatchObject({ standId: 7, note: 'Hurt ankle', pin: expect.any(Object) });
    });

    it('so is an OverdueAlert or a HarvestShare', () => {
      const overdue: AppMessage = {
        ...base,
        type: AppMessageType.OverdueAlert,
        subject: 5,
      };
      expect(decodeAppMessage(withUnknownEnum(overdue, 'mode', 99))).toEqual(overdue);
      const harvest: AppMessage = {
        ...base,
        type: AppMessageType.HarvestShare,
        species: 'Deer',
      };
      expect(decodeAppMessage(withUnknownEnum(harvest, 'mode', 99))).toEqual(harvest);
    });
  });

  it('keeps typical messages small', () => {
    const sizes = {
      checkInSpot: encodeAppMessage({
        type: AppMessageType.CheckIn,
        id: 0x12345678,
        sender: 0xa1b2c3d4,
        time: 1_764_150_000,
        mode: CheckInMode.Spot,
        pin: { lat: 44.123456, lon: -93.654321 },
      }).length,
      receipt: encodeAppMessage({
        type: AppMessageType.Receipt,
        id: 7,
        sender: 9,
        ackedId: 0x12345678,
      }).length,
    };
    expect(sizes.checkInSpot).toBe(30);
    expect(sizes.receipt).toBe(17);
  });

  it('stores coordinates at 1e-7 degree resolution', () => {
    const m = decodeAppMessage(
      encodeAppMessage({
        type: AppMessageType.CheckIn,
        id: 1,
        sender: 2,
        mode: CheckInMode.Spot,
        pin: { lat: 44.12345678, lon: -93.98765432 },
      }),
    ) as { pin: { lat: number; lon: number } };
    expect(m.pin.lat).toBeCloseTo(44.1234568, 7);
    expect(m.pin.lon).toBeCloseTo(-93.9876543, 7);
  });

  it('omits a zero/absent timestamp', () => {
    const withTime = encodeAppMessage({
      type: AppMessageType.CheckOut,
      id: 1,
      sender: 2,
      time: 100,
    });
    const without = encodeAppMessage({ type: AppMessageType.CheckOut, id: 1, sender: 2 });
    const zero = encodeAppMessage({ type: AppMessageType.CheckOut, id: 1, sender: 2, time: 0 });
    expect(without.length).toBeLessThan(withTime.length);
    expect(zero).toEqual(without);
    expect(decodeAppMessage(without).time).toBeUndefined();
  });

  it('carries UTF-8 notes', () => {
    const m = decodeAppMessage(
      encodeAppMessage({ type: AppMessageType.HelpRequest, id: 1, sender: 2, note: 'Café 🦌' }),
    ) as { note: string };
    expect(m.note).toBe('Café 🦌');
  });

  it('works without a stand: spot, on the move, or no location at all', () => {
    for (const msg of [
      { type: AppMessageType.CheckIn, id: 1, sender: 2, mode: CheckInMode.Moving } as const,
      { type: AppMessageType.HelpRequest, id: 1, sender: 2 } as const,
      { type: AppMessageType.OverdueAlert, id: 1, sender: 2, subject: 3 } as const,
    ]) {
      expect(decodeAppMessage(encodeAppMessage(msg))).toEqual(msg);
    }
  });

  describe('encoder validation', () => {
    const ok = { type: AppMessageType.CheckOut, id: 1, sender: 2 } as const;

    it.each([
      ['zero id', { ...ok, id: 0 }],
      ['negative id', { ...ok, id: -1 }],
      ['fractional id', { ...ok, id: 1.5 }],
      ['id over 32 bits', { ...ok, id: 2 ** 32 }],
      ['zero sender', { ...ok, sender: 0 }],
      ['negative time', { ...ok, time: -5 }],
    ])('rejects %s', (_n, msg) => {
      expect(() => encodeAppMessage(msg as AppMessage)).toThrow(AppCodecError);
      // The same check without a throw, for a message read back from the phone.
      expect(isEncodable(msg as AppMessage)).toBe(false);
    });

    it('isEncodable accepts a message that encodes', () => {
      expect(isEncodable(ok)).toBe(true);
    });

    it('rejects out-of-range coordinates', () => {
      for (const p of [
        { lat: 91, lon: 0 },
        { lat: 0, lon: -181 },
        { lat: NaN, lon: 0 },
      ]) {
        expect(() =>
          encodeAppMessage({
            type: AppMessageType.CheckIn,
            id: 1,
            sender: 2,
            mode: CheckInMode.Spot,
            pin: p,
          }),
        ).toThrow(AppCodecError);
      }
    });

    it('rejects a bad mode, missing species, zero receipt target and zero overdue subject', () => {
      expect(() =>
        encodeAppMessage({
          type: AppMessageType.CheckIn,
          id: 1,
          sender: 2,
          mode: 9 as CheckInMode,
        }),
      ).toThrow(AppCodecError);
      expect(() =>
        encodeAppMessage({ type: AppMessageType.HarvestShare, id: 1, sender: 2, species: '' }),
      ).toThrow(AppCodecError);
      expect(() =>
        encodeAppMessage({ type: AppMessageType.Receipt, id: 1, sender: 2, ackedId: 0 }),
      ).toThrow(AppCodecError);
      expect(() =>
        encodeAppMessage({ type: AppMessageType.OverdueAlert, id: 1, sender: 2, subject: 0 }),
      ).toThrow(AppCodecError);
      expect(() =>
        encodeAppMessage({ type: 42 as AppMessageType.CheckOut, id: 1, sender: 2 }),
      ).toThrow(AppCodecError);
    });

    it('flags messages over the type budget but still encodes them', () => {
      const long = {
        type: AppMessageType.HelpRequest,
        id: 1,
        sender: 2,
        note: 'x'.repeat(60),
      } as const;
      const bytes = encodeAppMessage(long);
      expect(isWithinBudget(AppMessageType.HelpRequest, bytes)).toBe(false);
      expect(decodeAppMessage(bytes)).toEqual(long);
    });

    it('rejects messages over the 200-byte hard cap', () => {
      try {
        encodeAppMessage({
          type: AppMessageType.HelpRequest,
          id: 1,
          sender: 2,
          note: 'x'.repeat(190),
        });
        throw new Error('expected a throw');
      } catch (e) {
        expect(e).toBeInstanceOf(AppCodecError);
        expect((e as AppCodecError).code).toBe('too-large');
      }
    });
  });

  describe('decoder', () => {
    const valid = encodeAppMessage({ type: AppMessageType.Receipt, id: 5, sender: 6, ackedId: 7 });
    const code = (bytes: Uint8Array) => {
      try {
        decodeAppMessage(bytes);
        return 'ok';
      } catch (e) {
        return (e as AppCodecError).code;
      }
    };

    it('rejects short, oversized, other-version and unknown-type payloads', () => {
      expect(code(new Uint8Array(0))).toBe('too-short');
      expect(code(Uint8Array.of(1))).toBe('too-short');
      expect(code(new Uint8Array(201).fill(1))).toBe('too-large');
      expect(code(Uint8Array.of(2, ...valid.subarray(1)))).toBe('unsupported-version');
      expect(code(Uint8Array.of(1, 99, ...valid.subarray(2)))).toBe('unknown-type');
    });

    it('requires message id and sender', () => {
      expect(code(Uint8Array.of(1, AppMessageType.CheckOut))).toBe('missing-field');
    });

    it('requires type-specific fields', () => {
      const header = valid.subarray(0, 12); // version, type, id, sender
      expect(code(Uint8Array.of(header[0]!, AppMessageType.CheckIn, ...header.subarray(2)))).toBe(
        'missing-field',
      );
      expect(code(Uint8Array.of(header[0]!, AppMessageType.Receipt, ...header.subarray(2)))).toBe(
        'missing-field',
      );
      expect(
        code(Uint8Array.of(header[0]!, AppMessageType.HarvestShare, ...header.subarray(2))),
      ).toBe('missing-field');
      expect(
        code(Uint8Array.of(header[0]!, AppMessageType.StandListVersion, ...header.subarray(2))),
      ).toBe('missing-field');
      expect(
        code(Uint8Array.of(header[0]!, AppMessageType.OverdueAlert, ...header.subarray(2))),
      ).toBe('missing-field');
      // An answer names the request (asker and id) and the answer; an end names the request.
      for (const type of [AppMessageType.HelpReply, AppMessageType.HelpEnded]) {
        expect(code(Uint8Array.of(header[0]!, type, ...header.subarray(2)))).toBe('missing-field');
      }
      const noAnswer = encodeAppMessage({
        type: AppMessageType.OverdueAlert,
        id: 1,
        sender: 2,
        subject: 3,
        checkInId: 4,
      });
      expect(
        code(Uint8Array.of(noAnswer[0]!, AppMessageType.HelpReply, ...noAnswer.subarray(2))),
      ).toBe('missing-field');
    });

    it('drops a HelpReply whose answer it cannot read: the answer is required', () => {
      const bytes = encodeAppMessage({
        type: AppMessageType.HelpReply,
        id: 1,
        sender: 2,
        subject: 3,
        ackedId: 4,
        answer: HelpAnswer.Coming,
      });
      const bad = Uint8Array.from(bytes);
      bad[bad.length - 1] = 7; // the answer is the last varint
      expect(code(bad)).toBe('missing-field');
    });

    it('skips unknown fields from newer app versions', () => {
      // field 30 varint (tag 0xf0 0x01) = 5, field 31 length-delimited "hi"
      const extra = Uint8Array.of(0xf0, 0x01, 0x05, 0xfa, 0x01, 0x02, 0x68, 0x69);
      expect(decodeAppMessage(Uint8Array.of(...valid, ...extra))).toEqual(decodeAppMessage(valid));
    });

    it('rejects a known field with the wrong wire type', () => {
      // field 1 (id) as varint instead of fixed32
      expect(code(Uint8Array.of(1, AppMessageType.CheckOut, 0x08, 0x05))).toBe('malformed');
    });

    it('rejects truncated bodies', () => {
      for (let cut = 3; cut < valid.length; cut++) {
        expect(code(valid.subarray(0, cut))).not.toBe('ok');
      }
    });

    it('drops a CheckIn whose mode it cannot read: the mode is required', () => {
      const bytes = encodeAppMessage({
        type: AppMessageType.CheckIn,
        id: 1,
        sender: 2,
        mode: CheckInMode.Stand,
      });
      const patched = bytes.slice();
      patched[patched.length - 1] = 77; // mode value
      expect(code(patched)).toBe('missing-field');
    });

    it('never throws from tryDecodeAppMessage on random bytes', () => {
      const random = seededRandom(1234);
      for (let i = 0; i < 2000; i++) {
        const len = random(1)[0]! % 64;
        const bytes = random(len);
        if (len > 0 && i % 2 === 0) bytes[0] = APP_PROTOCOL_VERSION;
        if (len > 1 && i % 2 === 0) bytes[1] = (bytes[1]! % 7) + 1;
        expect(() => tryDecodeAppMessage(bytes)).not.toThrow();
      }
    });
  });

  it('schemas never use a field number twice within one message type', () => {
    for (const [type, schema] of Object.entries(APP_MESSAGE_SCHEMAS)) {
      const numbers = ['id', 'sender', 'time', ...schema.fields].flatMap((name) => {
        const spec = FIELDS[name as keyof typeof FIELDS];
        return spec.kind === 'latlon' ? [spec.latNo, spec.lonNo] : [spec.no];
      });
      expect({ type, numbers: new Set(numbers).size }).toEqual({ type, numbers: numbers.length });
      for (const req of schema.required) expect(schema.fields).toContain(req);
    }
  });

  it('de-duplication key is sender + message id', () => {
    expect(appMessageKey({ sender: 1, id: 2 })).toBe('1:2');
    expect(appMessageKey({ sender: 1, id: 2 })).not.toBe(appMessageKey({ sender: 2, id: 2 }));
  });
});
