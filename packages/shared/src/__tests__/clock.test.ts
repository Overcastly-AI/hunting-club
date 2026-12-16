import { clubTimeZone, formatClockTime, isTimeZone, localTimeZone } from '../clock';

describe('formatClockTime', () => {
  it('formats a 12-hour clock with AM and PM', () => {
    expect(formatClockTime(new Date(2026, 10, 30, 6, 52))).toBe('6:52 AM');
    expect(formatClockTime(new Date(2026, 10, 30, 0, 5))).toBe('12:05 AM');
    expect(formatClockTime(new Date(2026, 10, 30, 12, 0))).toBe('12:00 PM');
    expect(formatClockTime(new Date(2026, 10, 30, 16, 58))).toBe('4:58 PM');
  });
});

describe('isTimeZone', () => {
  it('takes IANA names Intl knows, never an offset or a made-up zone', () => {
    expect(isTimeZone('America/Chicago')).toBe(true);
    expect(isTimeZone('UTC')).toBe(true);
    expect(isTimeZone('America/Argentina/Buenos_Aires')).toBe(true);
    expect(isTimeZone('+01:00')).toBe(false);
    expect(isTimeZone('America/Nowhere')).toBe(false);
    expect(isTimeZone('')).toBe(false);
  });
});

describe('clubTimeZone', () => {
  it("is the club's own zone, else this device's (a club saved before club time zones)", () => {
    expect(clubTimeZone({ timeZone: 'America/Denver' })).toBe('America/Denver');
    expect(clubTimeZone({})).toBe(localTimeZone());
    expect(clubTimeZone(null)).toBe(localTimeZone());
  });

  it('counts in UTC where the device cannot say its zone, so a day is a real calendar day', () => {
    const read = jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions');
    read.mockImplementation(() => {
      throw new RangeError('no time zone');
    });
    try {
      expect(clubTimeZone({})).toBe('UTC');
    } finally {
      read.mockRestore();
    }
  });
});
