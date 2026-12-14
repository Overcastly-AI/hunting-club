import {
  APP_MESSAGE_BUDGETS,
  FIELDS,
  APP_PROTOCOL_VERSION,
  AppMessageType,
  CheckInMode,
  HARVEST_SEX_CODES,
  HelpAnswer,
  LOCATION_SHARE_CODES,
  MAX_APP_PAYLOAD_BYTES,
  decodeAppMessage,
  encodeAppMessage,
  isWithinBudget,
  type AppMessage,
} from '../codec/appPort';
import { DERIVED_MESH_IDS, derivedMeshId } from '@huntclub/shared';

import { MAX_U32, base, pin } from '../testing/appPortFixtures';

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
});

describe('app-port codec', () => {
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
});

describe('app-port codec', () => {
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
});
