// The app-port codec's encoder validation.

import {
  AppCodecError,
  AppMessageType,
  CheckInMode,
  decodeAppMessage,
  encodeAppMessage,
  isEncodable,
  isWithinBudget,
  type AppMessage,
} from '../codec/appPort';

import { code, valid } from '../testing/appPortFixtures';

const ok = { type: AppMessageType.CheckOut, id: 1, sender: 2 } as const;

describe('app-port codec', () => {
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
});

describe('app-port codec', () => {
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
});

describe('app-port codec', () => {
  describe('encoder validation', () => {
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
  });
});

describe('app-port codec', () => {
  describe('encoder validation', () => {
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
  });
});

describe('app-port codec', () => {
  describe('encoder validation', () => {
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
  });
});
