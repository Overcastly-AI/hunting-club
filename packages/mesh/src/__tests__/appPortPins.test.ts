/**
 * A received placement pin is held to the same range the encoder writes (latitude within 90°,
 * longitude within 180°): a pin off the globe is dropped, the message itself is kept, as for a
 * pin with a part missing. An Ask for a Hand is never lost over a bad pin.
 */
import { BinaryWriter, WireType } from '@bufbuild/protobuf/wire';
import {
  AppCodecError,
  AppMessageType,
  CheckInMode,
  FIELDS,
  decodeAppMessage,
  encodeAppMessage,
  type AppMessage,
} from '../codec/appPort';

const base = { id: 7, sender: 0xa11ce001, time: 1_700_000_000 };
const PIN = FIELDS.pin as { latNo: number; lonNo: number };

/** `msg` with a pin written as raw 1e-7 degree values, as any sender could put on the air. */
function withRawPin(msg: AppMessage, latE7: number, lonE7: number): Uint8Array {
  const pin = new BinaryWriter()
    .tag(PIN.latNo, WireType.Bit32)
    .sfixed32(latE7)
    .tag(PIN.lonNo, WireType.Bit32)
    .sfixed32(lonE7)
    .finish();
  return Uint8Array.from([...encodeAppMessage(msg), ...pin]);
}

const checkIn: AppMessage = { ...base, type: AppMessageType.CheckIn, mode: CheckInMode.Moving };
const help: AppMessage = { ...base, type: AppMessageType.HelpRequest, note: 'Ankle' };

describe('received placement pins', () => {
  it.each([
    ['latitude over 90°', 900_000_001, 0],
    ['latitude under -90°', -900_000_001, 0],
    ['longitude over 180°', 0, 1_800_000_001],
    ['longitude under -180°', 0, -1_800_000_001],
    ['the largest sfixed32 on both', 0x7fffffff, -0x80000000],
  ])('drops a pin with %s and keeps the message', (_name, lat, lon) => {
    expect(decodeAppMessage(withRawPin(checkIn, lat, lon))).toEqual(checkIn);
    expect(decodeAppMessage(withRawPin(help, lat, lon))).toEqual(help);
  });

  it('keeps a pin on the edge of the range', () => {
    const decoded = decodeAppMessage(withRawPin(checkIn, -900_000_000, 1_800_000_000));
    expect(decoded).toEqual({ ...checkIn, pin: { lat: -90, lon: 180 } });
  });

  it('refuses to send the same pin it drops (one range for both)', () => {
    expect(() => encodeAppMessage({ ...checkIn, pin: { lat: 90.0000001, lon: 0 } })).toThrow(
      AppCodecError,
    );
    expect(() => encodeAppMessage({ ...checkIn, pin: { lat: 0, lon: -180.0000001 } })).toThrow(
      AppCodecError,
    );
  });
});
