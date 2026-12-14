// The app-port codec under Zone only (Milestone 17), and unknown enum values (forward
// compatibility).

import {
  FIELDS,
  APP_PROTOCOL_VERSION,
  AppCodecError,
  AppMessageType,
  CheckInMode,
  LOCATION_SHARE_CODES,
  MAX_APP_PAYLOAD_BYTES,
  decodeAppMessage,
  encodeAppMessage,
  isWithinBudget,
  tryDecodeAppMessage,
  type AppMessage,
} from '../codec/appPort';
import { BinaryReader, BinaryWriter, WireType } from '@bufbuild/protobuf/wire';
import { DERIVED_MESH_IDS } from '@huntclub/shared';

import { MAX_U32, base, pin } from '../testing/appPortFixtures';

/** `msg` as a newer app would send it: enum `field` added last with a `value` we don't know. */
function withUnknownEnum(msg: AppMessage, field: 'share' | 'policy' | 'mode', value: number) {
  const extra = new BinaryWriter()
    .tag((FIELDS[field] as { no: number }).no, WireType.Varint)
    .uint32(value)
    .finish();
  return Uint8Array.from([...encodeAppMessage(msg), ...extra]);
}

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

describe('app-port codec', () => {
  describe('zone only (Milestone 17)', () => {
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
  });
});

describe('app-port codec', () => {
  describe('zone only (Milestone 17)', () => {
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
  });
});

describe('app-port codec', () => {
  describe('zone only (Milestone 17)', () => {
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
  });
});

describe('app-port codec', () => {
  describe('zone only (Milestone 17)', () => {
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
  });
});

describe('app-port codec', () => {
  describe('zone only (Milestone 17)', () => {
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
});
