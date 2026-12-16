// Location privacy of harvest shares under Zone only.

import { AppMessageType, CheckInMode, LOCATION_SHARE_CODES } from '@huntclub/mesh';
import { tick, type FakeAir } from '@huntclub/mesh/testing';
import type { ZoneWhere } from '../placement';
import { HarvestSharer, type HarvestToShare } from '../harvest';
import { HOME, onAir, settle } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import {
  CREEK_BOTTOM,
  CREEK_STAND,
  NORTH_FARM,
  RIDGE,
  club,
  zoneOf,
} from '../testing/privacyFixtures';
import { positionsFrom } from '../testing/clubFixtures';

fakeTimersFromT0();

/** A buck taken from Creek Stand, as the phone logged it from the check-in. */
const buck: HarvestToShare = {
  species: 'Deer',
  sex: 'male',
  note: '8 point',
  placement: { mode: CheckInMode.Stand, standId: CREEK_STAND, pin: HOME },
};

type Club = Awaited<ReturnType<typeof club>>;

const sharer = (p: Club['alice']) =>
  new HarvestSharer(p.ctx, { privacy: p.privacy, checkIns: p.checkIns, zoneOf });

/** Every pin, stand id and position that left Alice's phone, from the air itself. */
const exactOnAir = (air: FakeAir, from: number) => ({
  positions: positionsFrom(air, from),
  pins: onAir(air, AppMessageType.HarvestShare).filter((m) => m.pin || m.standId).length,
});

async function sharedFromStand(policy: 'exact' | 'zone', addExactSpot?: boolean) {
  const c = await club({ policy });
  c.alice.checkIns.checkIn({ mode: CheckInMode.Stand, standId: CREEK_STAND, pin: HOME });
  await tick(1_000);
  await settle(sharer(c.alice).share(buck, 0, { addExactSpot }).result);
  return { ...c, sent: onAir(c.air, AppMessageType.HarvestShare) };
}

let zoneNow = CREEK_BOTTOM;

const movingZoneOf = (): ZoneWhere => ({ propertyId: NORTH_FARM, zoneId: zoneNow });

const onTheMove: HarvestToShare = {
  species: 'Deer',
  sex: 'male',
  placement: { mode: CheckInMode.Moving, pin: HOME },
};

async function loggedThenMoved(policy: 'exact' | 'zone') {
  zoneNow = CREEK_BOTTOM;
  const c = await club({ policy });
  const s = new HarvestSharer(c.alice.ctx, { privacy: c.alice.privacy, zoneOf: movingZoneOf });
  const logged = { ...onTheMove, where: s.whereToKeep(onTheMove) };
  zoneNow = RIDGE;
  return { ...c, s, logged };
}

describe('harvest shares under Zone only', () => {
  it('sends the zone by default: no pin, no stand id, and no position leaves the phone', async () => {
    const { alice, air, sent } = await sharedFromStand('zone');
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toHaveProperty('pin');
    expect(sent[0]).not.toHaveProperty('standId');
    expect(sent[0]).toMatchObject({
      species: 'Deer',
      note: '8 point',
      mode: CheckInMode.Stand,
      propertyId: NORTH_FARM,
      zoneId: CREEK_BOTTOM,
      share: LOCATION_SHARE_CODES.zone,
    });
    expect(exactOnAir(air, alice.client.myNodeNum)).toEqual({ positions: 0, pins: 0 });
  });

  it('Add exact spot sends the stand and pin for that one share; the next is the zone again', async () => {
    const { alice, sent } = await sharedFromStand('zone', true);
    expect(sent[0]).toMatchObject({ standId: CREEK_STAND, pin: { lat: HOME.lat, lon: HOME.lon } });
    expect(sent[0]).not.toHaveProperty('share');
    expect(alice.checkIns.share).toBe('zone');
    const s = sharer(alice);
    expect(s.sharing({ addExactSpot: true })).toBe('exact');
    expect(s.sharing()).toBe('zone');
  });

  it('Show my exact location on: exact, as for check-ins', async () => {
    const { alice, air } = await club({ policy: 'zone' });
    alice.privacy.setShowExact(true);
    await settle(sharer(alice).share(buck, 0).result);
    expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({ standId: CREEK_STAND });
  });

  it('under Exact nothing changes: the stand and pin, and no share field', async () => {
    const { sent } = await sharedFromStand('exact');
    expect(sent[0]).toMatchObject({ standId: CREEK_STAND, pin: { lat: HOME.lat, lon: HOME.lon } });
    expect(sent[0]).not.toHaveProperty('share');
    expect(sent[0]).not.toHaveProperty('propertyId');
  });
});

describe('harvest shares under Zone only', () => {
  it('off every property: share = zone with neither id', async () => {
    const { alice, air } = await club({ policy: 'zone' });
    const offGround = new HarvestSharer(alice.ctx, { privacy: alice.privacy, zoneOf: () => ({}) });
    await settle(offGround.share(buck, 0).result);
    const [sent] = onAir(air, AppMessageType.HarvestShare);
    expect(sent).toEqual(
      expect.not.objectContaining({
        propertyId: expect.anything(),
        zoneId: expect.anything(),
        pin: expect.anything(),
        standId: expect.anything(),
      }),
    );
    expect(sent!.share).toBe(LOCATION_SHARE_CODES.zone);
  });

  it('a harvest logged while not checked in says no place at all', async () => {
    const { alice, air } = await club({ policy: 'zone' });
    await settle(sharer(alice).share({ species: 'Turkey', sex: 'male' }, 0).result);
    const [sent] = onAir(air, AppMessageType.HarvestShare);
    expect(sent).toMatchObject({ species: 'Turkey' });
    for (const field of ['mode', 'pin', 'standId', 'propertyId', 'zoneId', 'share'])
      expect(sent).not.toHaveProperty(field);
  });
});

describe('harvest shares under Zone only', () => {
  describe('shared later: the zone where it was logged, never where the phone is now', () => {
    it('logged on the move in Creek Bottom, shared from the Ridge: Creek Bottom is sent', async () => {
      const { air, s, logged } = await loggedThenMoved('zone');
      expect(s.whereOf(logged)).toEqual({ propertyId: NORTH_FARM, zoneId: CREEK_BOTTOM });
      await settle(s.share(logged, 0).result);
      expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({
        mode: CheckInMode.Moving,
        propertyId: NORTH_FARM,
        zoneId: CREEK_BOTTOM,
        share: LOCATION_SHARE_CODES.zone,
      });
    });

    it('kept as off every property: still off, wherever the phone is now', async () => {
      const { air, s } = await loggedThenMoved('zone');
      await settle(s.share({ ...onTheMove, where: {} }, 0).result);
      const [sent] = onAir(air, AppMessageType.HarvestShare);
      expect(sent).not.toHaveProperty('zoneId');
      expect(sent).not.toHaveProperty('propertyId');
      expect(sent!.share).toBe(LOCATION_SHARE_CODES.zone);
    });

    it('logged on the move with no fix: nothing kept (not "off"), so a share uses the zone then', async () => {
      const { air, alice } = await loggedThenMoved('zone');
      let fix = false;
      const s = new HarvestSharer(alice.ctx, {
        privacy: alice.privacy,
        zoneOf: () => (fix ? movingZoneOf() : undefined),
      });
      const noFix = { ...onTheMove, placement: { mode: CheckInMode.Moving } };
      expect(s.whereToKeep(noFix)).toBeUndefined();
      fix = true;
      await settle(s.share(noFix, 0).result);
      expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({ zoneId: RIDGE });
    });

    it('a harvest logged before the zone was kept falls back to the zone now', async () => {
      const { air, s } = await loggedThenMoved('zone');
      await settle(s.share(onTheMove, 0).result);
      expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({ zoneId: RIDGE });
    });
  });
});

describe('harvest shares under Zone only', () => {
  describe('shared later: the zone where it was logged, never where the phone is now', () => {
    it('under Exact the kept zone changes nothing: the pin, no zone, no share field', async () => {
      const { air, s, logged } = await loggedThenMoved('exact');
      await settle(s.share(logged, 0).result);
      const [sent] = onAir(air, AppMessageType.HarvestShare);
      expect(sent).toMatchObject({ pin: { lat: HOME.lat, lon: HOME.lon } });
      for (const field of ['share', 'propertyId', 'zoneId']) expect(sent).not.toHaveProperty(field);
    });
  });

  it('the club went back to Exact mid-hunt: a share keeps to the zone until the next check-in', async () => {
    const { alice, air } = await club({ policy: 'zone' });
    alice.checkIns.checkIn({ mode: CheckInMode.Stand, standId: CREEK_STAND, pin: HOME });
    await tick(1_000);
    alice.privacy.setPolicy('exact');
    await settle(sharer(alice).share(buck, 0).result);
    expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({
      share: LOCATION_SHARE_CODES.zone,
    });
  });
});

describe('HarvestSharer message ids', () => {
  it('sends a retry under the id the first try went out under, so receivers show it once', async () => {
    const { alice, air } = await club({ policy: 'exact' });
    const s = sharer(alice);
    const first = s.share(buck, 0);
    await settle(first.result);
    const again = s.share({ ...buck, messageId: first.messageId }, 0);
    await settle(again.result);
    expect(again.messageId).toBe(first.messageId);
    const ids = onAir(air, AppMessageType.HarvestShare).map((m) => m.id);
    expect(ids).toEqual([first.messageId, first.messageId]);
    // A new harvest gets a new id.
    const other = s.share({ ...buck, species: 'Turkey' }, 0);
    await settle(other.result);
    expect(other.messageId).not.toBe(first.messageId);
  });
});
