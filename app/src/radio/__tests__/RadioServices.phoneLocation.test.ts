// The phone's location is read only while the app is on screen and we are checked in (or our Ask
// for a Hand is open): never by the sharing timer, the radio's reconnect, the check-in or the zone
// check while the app is in the background or the phone locked, and never while checked out.
// Positions then come from the radio's own GPS (docs/SPEC.md "Personal radio"). The one exception
// is safety: while our own Ask for a Hand is open (SPEC rule 7), the phone is still read in the
// background when the radio has no fresh fix, and that stops when the request ends.
// AppState is the same on iOS and Android here (fakeAway), so this holds on both.
import { CORE_CONFIG, LOCATION_SHARE_INTERVAL_MS } from '@huntclub/core';
import { onAir, positionsFrom } from '@huntclub/core/testing';
import { AppMessageType, CheckInMode, type PhonePosition } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';

import { fakeAway } from '../../test-utils/fakeAway';
import {
  clubChannelOf,
  radioServicesHooks,
  relink,
  testClub,
  testServices,
} from '../../test-utils/radioServices';

radioServicesHooks();

const HERE = { lat: 40, lon: -90 };

/** Long enough for the radio's writes and what it sends to reach the air. */
const SETTLE_MS = 10_000;

/** Services with a phone that always has a fresh fix, the app on screen until the test says. */
async function phoneServices(opts: { zoneOnly?: boolean } = {}) {
  const away = fakeAway();
  const phoneFix = jest.fn(async (): Promise<PhonePosition> => ({ ...HERE, time: Date.now() }));
  const club = opts.zoneOnly ? testClub({ locationPolicy: 'zone' }) : undefined;
  const services = await testServices(club, { phoneFix, away });
  if (club) await clubChannelOf(services.s);
  const sent = () => positionsFrom(services.air, services.client.myNodeNum);
  return { ...services, away, phoneFix, sent };
}

describe('checked in, sharing exact location (radio without a GPS fix)', () => {
  it('on screen, the phone shares its fix; away, the timer and a reconnect read nothing', async () => {
    const { s, radio, away, phoneFix, sent } = await phoneServices();
    s.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(SETTLE_MS);
    expect(phoneFix).toHaveBeenCalled();
    expect(sent()).toBeGreaterThan(0);

    away.set(true);
    phoneFix.mockClear();
    const before = sent();
    await tick(5 * LOCATION_SHARE_INTERVAL_MS);
    await relink(radio);
    expect(phoneFix).not.toHaveBeenCalled();
    expect(sent()).toBe(before);

    // Back on screen: the next share reads the phone again.
    away.set(false);
    await tick(LOCATION_SHARE_INTERVAL_MS);
    expect(phoneFix).toHaveBeenCalled();
    expect(sent()).toBeGreaterThan(before);
  });

  it('checked in while away (a slide just before the screen locked): nothing read', async () => {
    const { s, away, phoneFix, sent } = await phoneServices();
    away.set(true);
    s.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(3 * LOCATION_SHARE_INTERVAL_MS);
    expect(phoneFix).not.toHaveBeenCalled();
    expect(sent()).toBe(0);
  });
});

describe('checked out', () => {
  it('on screen, neither the timer nor a reconnect reads the phone or sends a position', async () => {
    const { s, radio, phoneFix, sent } = await phoneServices();
    s.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(SETTLE_MS);
    s.checkIns.checkOut();
    await tick(SETTLE_MS);
    phoneFix.mockClear();
    const before = sent();
    await tick(5 * LOCATION_SHARE_INTERVAL_MS);
    await relink(radio);
    expect(phoneFix).not.toHaveBeenCalled();
    expect(sent()).toBe(before);
  });

  it('never checked in: nothing read, on screen or away', async () => {
    const { radio, away, phoneFix } = await phoneServices();
    await tick(3 * LOCATION_SHARE_INTERVAL_MS);
    await relink(radio);
    away.set(true);
    await tick(3 * LOCATION_SHARE_INTERVAL_MS);
    await relink(radio);
    expect(phoneFix).not.toHaveBeenCalled();
  });
});

describe('Zone only, checked in', () => {
  it('away, the zone check reads nothing; on screen it reads again', async () => {
    const { s, away, phoneFix } = await phoneServices({ zoneOnly: true });
    s.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(0);
    away.set(true);
    phoneFix.mockClear();
    await tick(CORE_CONFIG.zonePresence.keepAliveMs);
    expect(phoneFix).not.toHaveBeenCalled();

    away.set(false);
    await tick(2 * CORE_CONFIG.zonePresence.fixEveryMs);
    expect(phoneFix).toHaveBeenCalled();
  });
});

describe('Ask for a Hand (safety, SPEC rule 7)', () => {
  it('open while away, radio with no fresh fix: the phone is read and copies carry it; it stops once help ends', async () => {
    const { s, radio, away, air, phoneFix } = await phoneServices();
    away.set(true);
    s.help.ask();
    await tick(60 * 60_000);
    expect(phoneFix).toHaveBeenCalled();
    const copies = onAir(air, AppMessageType.HelpRequest);
    expect(copies.length).toBeGreaterThan(1);
    expect(copies.at(-1)).toHaveProperty('pin', HERE);

    s.help.cancel();
    await tick(SETTLE_MS);
    phoneFix.mockClear();
    await tick(5 * LOCATION_SHARE_INTERVAL_MS);
    await relink(radio);
    expect(phoneFix).not.toHaveBeenCalled();
  });

  it('open, back on screen: the next copy looks for a fresher fix', async () => {
    const { s, away, phoneFix } = await phoneServices();
    away.set(true);
    s.help.ask();
    await tick(60_000);
    away.set(false);
    phoneFix.mockClear();
    await tick(60 * 60_000);
    expect(phoneFix).toHaveBeenCalled();
  });
});
