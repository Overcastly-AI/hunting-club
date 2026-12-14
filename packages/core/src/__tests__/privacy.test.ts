// Location privacy (Milestone 17, docs/SPEC.md "Location privacy"): two club members over FakeAir,
// each phone with its own LocationPrivacy. Alice hunts; Bob's phone is what the club sees.

import {
  AppMessageType,
  CheckInMode,
  HUNT_POSITION_PRECISION,
  LOCATION_SHARE_CODES,
} from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import type { Placement } from '../placement';
import { positionShown } from '../memberCheckIn';
import { MINUTE_MS } from '../config';
import { HelpRequester } from '../help';
import { LOCATION_SHARE_INTERVAL_MS } from '../locationShare';
import { HOME, onAir } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import {
  CREEK_BOTTOM,
  CREEK_STAND,
  NORTH_FARM,
  RIDGE,
  club,
  precisions,
  zoneOf,
} from '../testing/privacyFixtures';
import { positionsFrom } from '../testing/clubFixtures';

fakeTimersFromT0();

describe('zone-only CheckIn', () => {
  it.each<[string, Placement]>([
    ['at a stand', { mode: CheckInMode.Stand, standId: CREEK_STAND, pin: HOME }],
    ['at a spot', { mode: CheckInMode.Spot, pin: HOME, name: 'Big oak' }],
    ['in a zone', { mode: CheckInMode.Zone, zoneId: RIDGE, pin: HOME }],
    ['on the move', { mode: CheckInMode.Moving, pin: HOME }],
  ])('%s never carries a pin or a stand id: only mode, property, zone and share', async (_n, p) => {
    const { alice, air } = await club();
    alice.checkIns.checkIn(p);
    await tick(1_000);
    const [sent] = onAir(air, AppMessageType.CheckIn);
    expect(sent).not.toHaveProperty('pin');
    expect(sent).not.toHaveProperty('standId');
    expect(sent).toMatchObject({
      mode: p.mode,
      propertyId: NORTH_FARM,
      zoneId: p.mode === CheckInMode.Zone ? RIDGE : CREEK_BOTTOM,
      share: LOCATION_SHARE_CODES.zone,
    });
    expect(alice.checkIns.share).toBe('zone');
    expect(alice.checkIns.current?.where).toEqual({
      propertyId: NORTH_FARM,
      zoneId: p.mode === CheckInMode.Zone ? RIDGE : CREEK_BOTTOM,
    });
  });

  it('off every property: neither id, still share = zone', async () => {
    const { alice, air } = await club({ checkIn: { zoneOf: () => ({}) } });
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(1_000);
    const [sent] = onAir(air, AppMessageType.CheckIn);
    expect(sent).toEqual(
      expect.not.objectContaining({ propertyId: expect.anything(), zoneId: expect.anything() }),
    );
    expect(sent!.share).toBe(LOCATION_SHARE_CODES.zone);
  });
});

describe('zone-only CheckIn', () => {
  it('under Exact it is as before, plus share = exact; nobody can choose zone only', async () => {
    const { alice, air } = await club({ policy: 'exact' });
    alice.privacy.setShowExact(false);
    alice.checkIns.checkIn({ mode: CheckInMode.Stand, standId: CREEK_STAND, pin: HOME });
    await tick(1_000);
    expect(onAir(air, AppMessageType.CheckIn)[0]).toMatchObject({
      standId: CREEK_STAND,
      pin: { lat: HOME.lat, lon: HOME.lon },
      share: LOCATION_SHARE_CODES.exact,
    });
    expect(alice.checkIns.sharingLocation).toBe(true);
  });
});

describe('zone-only CheckIn on the move with no fix (the phone cannot tell where it is)', () => {
  const noFixOnTheMove = (p: Placement) => (p.mode === CheckInMode.Moving ? undefined : zoneOf(p));

  it('keeps the zone the last check-in said: a stand to On the move, the party still sees it', async () => {
    const { alice, air } = await club({ checkIn: { zoneOf: noFixOnTheMove } });
    alice.checkIns.checkIn({ mode: CheckInMode.Stand, standId: CREEK_STAND });
    await tick(1_000);
    alice.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(1_000);
    const [, moved] = onAir(air, AppMessageType.CheckIn);
    expect(moved).toMatchObject({
      mode: CheckInMode.Moving,
      propertyId: NORTH_FARM,
      zoneId: CREEK_BOTTOM,
    });
    expect(alice.checkIns.current?.where).toEqual({
      propertyId: NORTH_FARM,
      zoneId: CREEK_BOTTOM,
    });
  });

  it('first check-in: where is unknown, not off every property', async () => {
    const { alice } = await club({ checkIn: { zoneOf: noFixOnTheMove } });
    alice.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(1_000);
    expect(alice.checkIns.share).toBe('zone');
    expect(alice.checkIns.current?.where).toBeUndefined();
  });
});

describe('positions under Zone only', () => {
  it('the radio has precision 0 on every channel and the phone never sends POSITION_APP', async () => {
    const { alice, bob, air } = await club();
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(2_000);
    expect(alice.checkIns.sharingLocation).toBe(false);
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    expect(alice.radio.broadcastOwnPosition()).toBe(false);
    await tick(3 * LOCATION_SHARE_INTERVAL_MS);
    expect(positionsFrom(air, alice.client.myNodeNum)).toBe(0);
    expect(bob.client.nodes.get(alice.client.myNodeNum)?.position).toBeUndefined();
  });

  it('Show my exact location: 32 on the hunt channel, a lone set_channel with no reboot', async () => {
    const { alice, air } = await club();
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(2_000);
    const reboots = alice.radio.reboots;
    const writes = alice.radio.adminLog.length;
    const checkIns = collect(alice.checkIns, 'change');

    alice.privacy.setShowExact(true);
    await tick(2_000);
    expect(alice.radio.adminLog.slice(writes).map((m) => m.payloadVariant.case)).toEqual([
      'setChannel',
    ]);
    expect(alice.radio.reboots).toBe(reboots);
    expect(precisions(alice.radio)).toEqual([HUNT_POSITION_PRECISION, ...Array(7).fill(0)]);
    // A fresh CheckIn says what we share now.
    expect(checkIns.at(-1)?.share).toBe('exact');
    expect(onAir(air, AppMessageType.CheckIn).at(-1)).toMatchObject({
      share: LOCATION_SHARE_CODES.exact,
      pin: { lat: HOME.lat, lon: HOME.lon },
    });
    expect(positionsFrom(air, alice.client.myNodeNum)).toBeGreaterThan(0);

    // Off again: back to 0, another lone set_channel.
    const back = alice.radio.adminLog.length;
    alice.privacy.setShowExact(false);
    await tick(2_000);
    expect(alice.radio.adminLog.slice(back).map((m) => m.payloadVariant.case)).toEqual([
      'setChannel',
    ]);
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    expect(alice.radio.reboots).toBe(reboots);
    expect(onAir(air, AppMessageType.CheckIn).at(-1)).not.toHaveProperty('pin');
  });
});

describe('positions under Zone only', () => {
  it('an open Ask for a Hand shares exact (32, a lone set_channel) until it ends', async () => {
    const { alice, bob, air } = await club();
    const help = new HelpRequester(alice.ctx, {
      getLocation: () => HOME,
      checkIns: alice.checkIns,
      schedule: { initialMs: 60 * MINUTE_MS },
    });
    alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(2_000);
    const reboots = alice.radio.reboots;
    const writes = alice.radio.adminLog.length;
    const checkInsBefore = onAir(air, AppMessageType.CheckIn).length;

    help.ask('Turned an ankle');
    await tick(2_000);
    expect(alice.privacy.helpOpen).toBe(true);
    expect(alice.checkIns.sharingLocation).toBe(true);
    expect(alice.radio.adminLog.slice(writes).map((m) => m.payloadVariant.case)).toEqual([
      'setChannel',
    ]);
    expect(alice.radio.reboots).toBe(reboots);
    expect(precisions(alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);
    // The request carries the exact pin, and the zone beside it; the check-in still says zone.
    expect(onAir(air, AppMessageType.HelpRequest)[0]).toMatchObject({
      pin: { lat: HOME.lat, lon: HOME.lon },
      zoneId: CREEK_BOTTOM,
      propertyId: NORTH_FARM,
    });
    expect(onAir(air, AppMessageType.CheckIn)).toHaveLength(checkInsBefore);
    expect(positionsFrom(air, alice.client.myNodeNum)).toBeGreaterThan(0);
    // Bob draws her dot while the request is open, never after.
    const heard = bob.client.nodes.get(alice.client.myNodeNum)!;
    const entry = bob.board.get(alice.client.myNodeNum)!;
    expect(positionShown(entry, heard.positionAt!, true)).toBe(true);
    expect(positionShown(entry, heard.positionAt!, false)).toBe(false);

    help.cancel();
    await tick(2_000);
    expect(alice.privacy.helpOpen).toBe(false);
    expect(alice.checkIns.sharingLocation).toBe(false);
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    expect(alice.radio.reboots).toBe(reboots);
    help.dispose();
  });
});
