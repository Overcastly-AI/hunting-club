/**
 * RadioServices over the core test party's mesh (FakeRadio, no Bluetooth), for the services'
 * tests. Every services object made here is tracked: call disposeServices() after each test.
 */
import { party } from '@huntclub/core/testing';
import { generatePartyChannelSet } from '@huntclub/mesh';
import { seededRandom, tick } from '@huntclub/mesh/testing';

import { RadioServices } from '../radio/RadioServices';
import {
  DEFAULT_SERVICES_OPTIONS,
  type RadioClub,
  type RadioServicesOptions,
} from '../radio/radioServicesOptions';

const created: RadioServices[] = [];

/** Keeps `s` to be disposed after the test (services built by hand). */
export function trackServices(s: RadioServices): RadioServices {
  created.push(s);
  return s;
}

/** Disposes every services object made (or tracked) since the last call. */
export function disposeServices(): void {
  for (const s of created.splice(0)) s.dispose();
}

/**
 * The hooks every RadioServices test file runs: simulated time (the radio writes' pacing, 200 ms
 * each, passes instantly), and every services object disposed after each test.
 */
export function radioServicesHooks() {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    disposeServices();
    jest.useRealTimers();
  });
}

/** How putting the club channels on the radio ended, once its writes have had time. */
export async function clubChannelOf(s: RadioServices) {
  const outcome = s.clubChannel;
  await tick(10_000);
  return outcome;
}

/** A club with one stand, one zone and its own channels. */
export const testClub = (overrides: Partial<RadioClub> = {}): RadioClub => ({
  clubId: '00000000-0000-4000-8000-00000000c1ab',
  graceMinutes: 45,
  stands: [{ meshId: 1, name: 'Creek Stand', position: { lat: 40, lon: -90 } }],
  zones: [{ meshId: 1, name: 'North 40' }],
  channelSet: generatePartyChannelSet({ random: seededRandom(42), name: 'Club' }),
  ...overrides,
});

/**
 * Services for the first phone of a two-phone party (radios without GPS), in `clubInfo` when
 * given; the party's own receipt services are stopped so only these answer.
 */
export async function testServices(
  clubInfo?: RadioClub,
  extra: Partial<RadioServicesOptions> = {},
) {
  const { phones, air } = await party({ size: 2, radio: { gpsPresent: false } });
  const phone = phones[0]!;
  const s = trackServices(
    new RadioServices(phone.client, {
      ...DEFAULT_SERVICES_OPTIONS,
      ...extra,
      ...(clubInfo ? { club: clubInfo } : {}),
    }),
  );
  for (const p of phones) p.receipts.stop();
  return { s, client: phone.client, radio: phone.radio, air };
}

/** The radio's link drops and comes back: a new handshake, a new 'ready'. */
export async function relink(radio: Awaited<ReturnType<typeof testServices>>['radio']) {
  radio.dropLink();
  radio.restoreLink();
  await tick(10_000);
}
