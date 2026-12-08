import { MINUTE_MS } from '@huntclub/shared';

import { meshSignalWords, signalBars, tracerouteWords } from '../meshSignal';

describe('meshSignalWords', () => {
  it('says the level and that it came direct', () => {
    expect(meshSignalWords({ kind: 'heard', level: 'strong', route: { kind: 'direct' } })).toEqual({
      short: 'Strong, direct',
      spoken: 'Strong signal, heard direct',
    });
  });

  it('says a relayed signal is the nearest relay’s, never the person’s', () => {
    expect(
      meshSignalWords({ kind: 'heard', level: 'ok', route: { kind: 'relayed', relays: 2 } }),
    ).toEqual({
      short: 'Via 2 relays, nearest OK',
      spoken: 'Heard through 2 relays. Signal from the nearest relay is OK',
    });
    expect(
      meshSignalWords({ kind: 'heard', level: null, route: { kind: 'relayed', relays: 1 } }).short,
    ).toBe('Via 1 relay');
  });

  it('claims no route or level it does not know', () => {
    expect(meshSignalWords({ kind: 'heard', level: 'weak', route: { kind: 'unknown' } })).toEqual({
      short: 'Weak',
      spoken: 'Weak signal',
    });
    expect(meshSignalWords({ kind: 'heard', level: null, route: { kind: 'unknown' } }).short).toBe(
      'Heard',
    );
  });

  it('says how long a radio has been quiet, or that it was never heard', () => {
    expect(meshSignalWords({ kind: 'quiet', ageMs: 12 * MINUTE_MS })).toEqual({
      short: 'Not heard for 12 min',
      spoken: 'Not heard for 12 minutes',
    });
    expect(meshSignalWords({ kind: 'never' }).short).toBe('Not heard yet');
  });
});

describe('signalBars', () => {
  it('draws 3, 2 or 1 bars by level, none when not heard lately', () => {
    const heard = (level: 'strong' | 'ok' | 'weak') =>
      signalBars({ kind: 'heard', level, route: { kind: 'direct' } });
    expect([heard('strong'), heard('ok'), heard('weak')]).toEqual([3, 2, 1]);
    expect(signalBars({ kind: 'quiet', ageMs: MINUTE_MS * 11 })).toBe(0);
    expect(signalBars({ kind: 'never' })).toBe(0);
  });
});

describe('tracerouteWords', () => {
  it('gives the weakest hop of the round trip, and how many relays', () => {
    const report = {
      towards: { relays: [7], snr: [8, -9] },
      back: { relays: [7], snr: [3, 6] },
    };
    expect(tracerouteWords({ status: 'answered', report }, 'Dale')).toBe(
      'OK all the way, there and back · via 1 relay',
    );
    expect(
      tracerouteWords(
        { status: 'answered', report: { towards: { relays: [], snr: [null] } } },
        'Dale',
      ),
    ).toBe('Their radio answered, but did not measure the signal · direct');
  });

  it('words a check that could not run, rounding the wait up to whole seconds', () => {
    expect(tracerouteWords({ status: 'tooSoon', retryInMs: 400 }, 'Dale')).toBe(
      'To save radio airtime, you can check again in 1 second.',
    );
    expect(tracerouteWords({ status: 'noAnswer' }, 'Dale')).toMatch(/^Dale’s radio didn’t answer/);
    expect(tracerouteWords({ status: 'notSent' }, 'Dale')).toMatch(/isn’t connected/);
  });
});
