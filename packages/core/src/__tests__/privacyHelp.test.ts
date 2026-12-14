// Location privacy of an Ask for a Hand: made while not checked in, and ended.

import { AppMessageType, CheckInMode, HUNT_POSITION_PRECISION, Protobufs } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import { CORE_CONFIG, MINUTE_MS } from '../config';
import { HelpRequester } from '../help';
import { LOCATION_SHARE_INTERVAL_MS } from '../locationShare';
import { HOME, onAir } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { club, precisions } from '../testing/privacyFixtures';
import { positionsFrom } from '../testing/clubFixtures';

fakeTimersFromT0();

describe('an Ask for a Hand while not checked in', () => {
  it('shares position (32 and the phone fix) until it ends, not just its first pin', async () => {
    const { alice, air } = await club({ policy: 'exact' });
    const help = new HelpRequester(alice.ctx, {
      getLocation: () => HOME,
      checkIns: alice.checkIns,
      schedule: { initialMs: 60 * MINUTE_MS },
    });
    expect(alice.checkIns.current).toBeNull();
    help.ask('Turned an ankle');
    await tick(2_000);
    expect(alice.checkIns.sharingLocation).toBe(true);
    expect(precisions(alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);
    const first = positionsFrom(air, alice.client.myNodeNum);
    await tick(2 * LOCATION_SHARE_INTERVAL_MS);
    expect(positionsFrom(air, alice.client.myNodeNum)).toBeGreaterThan(first);

    help.cancel();
    await tick(2_000);
    expect(alice.checkIns.sharingLocation).toBe(false);
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    const ended = positionsFrom(air, alice.client.myNodeNum);
    await tick(2 * LOCATION_SHARE_INTERVAL_MS);
    expect(positionsFrom(air, alice.client.myNodeNum)).toBe(ended);
    help.dispose();
  });
});

const ZEROS = Array(8).fill(0);

/** Alice checked in at a spot under Zone only, her Ask for a Hand not asked yet. */
async function checkedIn() {
  const c = await club();
  const help = new HelpRequester(c.alice.ctx, {
    getLocation: () => HOME,
    checkIns: c.alice.checkIns,
    schedule: { initialMs: 60 * MINUTE_MS },
  });
  c.alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  await tick(2_000);
  return { ...c, help };
}

/** The same, with her Ask for a Hand open (32 on the radio). */
async function helpOpen() {
  const c = await checkedIn();
  const request = c.help.ask('Turned an ankle');
  await tick(2_000);
  expect(precisions(c.alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);
  return { ...c, request };
}

const setChannels = (radio: { adminLog: readonly Protobufs.Admin.AdminMessage[] }, from = 0) =>
  radio.adminLog.slice(from).filter((m) => m.payloadVariant.case === 'setChannel');

const transactions = (radio: { adminLog: readonly Protobufs.Admin.AdminMessage[] }, from = 0) =>
  radio.adminLog.slice(from).filter((m) => m.payloadVariant.case === 'beginEditSettings');

describe('ending an Ask for a Hand, and the radio following what is wanted', () => {
  it('checking out ends it as "I\'m OK" does: one HelpEnded, and the next check-in is zone only', async () => {
    const { alice, air, help, request } = await helpOpen();
    const me = alice.client.myNodeNum;

    alice.checkIns.checkOut();
    await tick(2_000);
    expect(onAir(air, AppMessageType.HelpEnded)).toEqual([
      expect.objectContaining({ sender: me, ackedId: request.id }),
    ]);
    expect(help.current?.status).toBe('cancelled');
    expect(help.saved).toBeNull();
    expect(alice.privacy.helpOpen).toBe(false);
    expect(precisions(alice.radio)).toEqual(ZEROS);

    const positions = positionsFrom(air, me);
    alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(3 * LOCATION_SHARE_INTERVAL_MS);
    expect(alice.checkIns.sharingLocation).toBe(false);
    expect(precisions(alice.radio)).toEqual(ZEROS);
    expect(alice.radio.broadcastOwnPosition()).toBe(false);
    expect(positionsFrom(air, me)).toBe(positions);
    expect(onAir(air, AppMessageType.CheckIn).at(-1)).not.toHaveProperty('pin');
    // Sent once: a later "I'm OK" has nothing left to end.
    help.cancel();
    await tick(2_000);
    expect(onAir(air, AppMessageType.HelpEnded)).toHaveLength(1);
    help.dispose();
  });
});

describe('ending an Ask for a Hand, and the radio following what is wanted', () => {
  it('a failed write never lands after a later one: a retry puts on what is wanted then', async () => {
    const { alice, help } = await checkedIn();
    const writes = alice.radio.adminLog.length;
    // The radio fails the write for the open request (32)...
    let refused = 0;
    alice.radio.refuseAdmin = (m) => m.payloadVariant.case === 'setChannel' && refused++ === 0;
    help.ask();
    await tick(50);
    // ...and the hunter says "I'm OK" (0) before it is tried again: 32 must never land after.
    help.cancel();
    await tick(5 * MINUTE_MS);
    expect(precisions(alice.radio)).toEqual(ZEROS);
    const shared = setChannels(alice.radio, writes).filter(
      (m) =>
        m.payloadVariant.case === 'setChannel' &&
        m.payloadVariant.value.settings?.moduleSettings?.positionPrecision,
    );
    expect(shared).toEqual([]);
    help.dispose();
  });

  it('a narrowing write the radio failed is tried again while connected, with no reboot', async () => {
    const { alice, help } = await helpOpen();
    const reboots = alice.radio.reboots;
    const writes = alice.radio.adminLog.length;
    alice.radio.refuseAdmin = (m) => m.payloadVariant.case === 'setChannel';
    help.cancel();
    await tick(3 * MINUTE_MS);
    expect(precisions(alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);
    alice.radio.refuseAdmin = undefined;
    await tick(2 * CORE_CONFIG.sharingRetry.maxMs);
    expect(precisions(alice.radio)).toEqual(ZEROS);
    expect(alice.radio.reboots).toBe(reboots);
    expect(transactions(alice.radio, writes)).toEqual([]);
    // Then it stops: nothing more to write.
    const done = alice.radio.adminLog.length;
    await tick(10 * MINUTE_MS);
    expect(alice.radio.adminLog.length).toBe(done);
    help.dispose();
  });
});

describe('ending an Ask for a Hand, and the radio following what is wanted', () => {
  it('a zone-only check-in checks the radio: one left sharing goes to 0 (a lone set_channel)', async () => {
    const { alice } = await club();
    // Left at 32 from before (a write that never took, an app relaunched meanwhile).
    for (const c of [alice.radio.channels[0], alice.client.channels.get(0)]) {
      c!.settings!.moduleSettings!.positionPrecision = HUNT_POSITION_PRECISION;
    }
    const reboots = alice.radio.reboots;
    const writes = alice.radio.adminLog.length;
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(2_000);
    expect(alice.checkIns.sharingLocation).toBe(false);
    expect(precisions(alice.radio)).toEqual(ZEROS);
    expect(alice.radio.adminLog.slice(writes).map((m) => m.payloadVariant.case)).toEqual([
      'setChannel',
    ]);
    expect(alice.radio.reboots).toBe(reboots);
  });
});
