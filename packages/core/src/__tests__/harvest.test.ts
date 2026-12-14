import {
  AppMessageType,
  CheckInMode,
  HARVEST_SEX_CODES,
  LOCATION_SHARE_CODES,
  decodeAppMessage,
  encodeAppMessage,
  isWithinBudget,
} from '@huntclub/mesh';
import { NOTES_MAX } from '@huntclub/shared';
import { harvestShareMessage } from '../harvest';

const base = { id: 0xdeadbeef, sender: 0x12345678, time: 1_790_000_000 };

describe('harvestShareMessage', () => {
  it('carries species, sex and where, and round-trips through the codec', () => {
    const msg = harvestShareMessage(
      {
        species: ' Deer ',
        sex: 'male',
        note: '8 point',
        placement: { mode: CheckInMode.Stand, standId: 7, pin: { lat: 40.79, lon: -77.86 } },
      },
      base,
    );
    expect(msg).toMatchObject({
      species: 'Deer',
      sex: HARVEST_SEX_CODES.male,
      standId: 7,
      note: '8 point',
    });
    const decoded = decodeAppMessage(encodeAppMessage(msg));
    expect(decoded).toMatchObject({
      type: AppMessageType.HarvestShare,
      species: 'Deer',
      note: '8 point',
    });
  });

  it('shortens a long note to fit the 80-byte budget and keeps the species', () => {
    const msg = harvestShareMessage(
      {
        species: 'Turkey',
        sex: 'unknown',
        note: 'Long beard, big spurs, came in silent to the decoy at first light behind the creek',
        placement: { mode: CheckInMode.Moving, pin: { lat: 40.79, lon: -77.86 } },
      },
      base,
    );
    expect(msg.species).toBe('Turkey');
    expect(msg.note?.length).toBeGreaterThan(0);
    expect(msg.note!.length).toBeLessThan(60);
    expect(isWithinBudget(AppMessageType.HarvestShare, encodeAppMessage(msg))).toBe(true);
  });
});

describe('harvestShareMessage', () => {
  // A note may be as long as the harvest form allows: far over the radio's 200-byte cap.
  it.each([
    ['letters', 'a'],
    ['accented letters (2 bytes each)', 'é'],
    ['emoji (4 bytes each)', '🦌'],
  ])('shortens a %s note of NOTES_MAX characters instead of failing the share', (_name, unit) => {
    const note = unit.repeat(NOTES_MAX);
    const msg = harvestShareMessage(
      {
        species: 'Deer',
        sex: 'male',
        note,
        placement: { mode: CheckInMode.Spot, pin: { lat: 40.79, lon: -77.86 } },
      },
      base,
    );
    expect(msg.note).toBeTruthy();
    expect(note.startsWith(msg.note!)).toBe(true);
    // Whole characters only: never half an emoji.
    expect([...msg.note!].every((c) => c === unit)).toBe(true);
    const bytes = encodeAppMessage(msg);
    expect(isWithinBudget(AppMessageType.HarvestShare, bytes)).toBe(true);
    expect(decodeAppMessage(bytes)).toMatchObject({ species: 'Deer', note: msg.note });
  });

  // One character as the hunter sees it can be several code points: never split one.
  it.each([
    ['a family emoji (5 code points)', '👨‍👩‍👧'],
    ['a flag (2 code points)', '🇺🇸'],
    ['a thumbs up with a skin tone', '👍🏽'],
    ['a letter with a combining accent', 'e\u0301'],
  ])('shortens a note of %s on whole characters', (_name, unit) => {
    const msg = harvestShareMessage(
      { species: 'Deer', sex: 'male', note: unit.repeat(NOTES_MAX) },
      base,
    );
    expect(msg.note).toBeTruthy();
    expect(msg.note!.split(unit).every((rest) => rest === '')).toBe(true);
    expect(isWithinBudget(AppMessageType.HarvestShare, encodeAppMessage(msg))).toBe(true);
  });
});

describe('harvestShareMessage', () => {
  it('a zone-only share carries the zone and share = zone, never the pin or the stand', () => {
    const msg = harvestShareMessage(
      {
        species: 'Deer',
        sex: 'male',
        placement: { mode: CheckInMode.Stand, standId: 7, pin: { lat: 40.79, lon: -77.86 } },
      },
      base,
      { propertyId: 2, zoneId: 9 },
    );
    const decoded = decodeAppMessage(encodeAppMessage(msg));
    expect(decoded).toMatchObject({
      mode: CheckInMode.Stand,
      propertyId: 2,
      zoneId: 9,
      share: LOCATION_SHARE_CODES.zone,
    });
    expect(decoded).not.toHaveProperty('pin');
    expect(decoded).not.toHaveProperty('standId');
  });

  it('drops the note when nothing fits and leaves it out when empty', () => {
    expect(
      harvestShareMessage({ species: 'Deer', sex: 'female', note: '   ' }, base).note,
    ).toBeUndefined();
  });
});
