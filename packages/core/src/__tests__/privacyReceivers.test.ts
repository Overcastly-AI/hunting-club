// Location privacy on receiving phones, and ZonePresence.

import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';
import type { ZoneWhere } from '../placement';
import { positionShown } from '../memberCheckIn';
import { CORE_CONFIG, SECOND_MS } from '../config';
import { ZonePresenceSender } from '../zonePresence';
import { HOME, onAir } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { CREEK_BOTTOM, NORTH_FARM, RIDGE, club } from '../testing/privacyFixtures';

fakeTimersFromT0();

describe('receivers', () => {
  it("a zone-only CheckIn forgets the hunter's position and later stock positions are not drawn", async () => {
    const { alice, bob } = await club({ policy: 'exact' });
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(2_000);
    const node = alice.client.myNodeNum;
    expect(bob.client.nodes.get(node)?.position).toBeDefined();

    // The club changes to Zone only: Alice's phone narrows at once.
    alice.privacy.setPolicy('zone');
    await tick(2_000);
    expect(bob.board.get(node)).toMatchObject({
      share: 'zone',
      propertyId: NORTH_FARM,
      zoneId: CREEK_BOTTOM,
    });
    expect(bob.board.get(node)).not.toHaveProperty('pin');
    expect(bob.client.nodes.get(node)?.position).toBeUndefined();

    // A relay replaying an old position, or a radio still set to share: kept, never drawn.
    alice.radio.gps = { lat: HOME.lat + 0.01, lon: HOME.lon };
    alice.radio.channels[0]!.settings!.moduleSettings!.positionPrecision = 32;
    expect(alice.radio.broadcastOwnPosition()).toBe(true);
    await tick(1_000);
    const heard = bob.client.nodes.get(node)!;
    expect(heard.position).toBeDefined();
    expect(positionShown(bob.board.get(node)!, heard.positionAt!)).toBe(false);
  });
});

describe('receivers', () => {
  it('ZonePresence moves the hunter; a late, older one never moves them back', async () => {
    const { alice, bob } = await club();
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(2_000);
    const node = alice.client.myNodeNum;
    const send = (time: number, where: ZoneWhere) =>
      alice.client.sendAppMessage(
        { type: AppMessageType.ZonePresence, id: time, sender: node, time, ...where },
        { wantAck: false },
      );
    const t = Math.floor(Date.now() / 1000);
    send(t + 60, { propertyId: NORTH_FARM, zoneId: RIDGE });
    await tick(1_000);
    expect(bob.board.get(node)).toMatchObject({ zoneId: RIDGE, zoneSentAt: t + 60 });
    send(t + 30, { propertyId: NORTH_FARM, zoneId: CREEK_BOTTOM });
    await tick(1_000);
    expect(bob.board.get(node)!.zoneId).toBe(RIDGE);
    // Off the property: both ids gone.
    send(t + 90, {});
    await tick(1_000);
    expect(bob.board.get(node)).not.toHaveProperty('zoneId');
    expect(bob.board.get(node)).not.toHaveProperty('propertyId');
    // Heard just now: zone freshness reads from it.
    expect(Date.now() - bob.board.get(node)!.zoneHeardAt!).toBeLessThanOrEqual(1_000);
  });

  it('a ZonePresence from someone not checked in zone only is ignored', async () => {
    const { alice, bob } = await club({ policy: 'exact' });
    alice.client.sendAppMessage(
      {
        type: AppMessageType.ZonePresence,
        id: 5,
        sender: alice.client.myNodeNum,
        zoneId: RIDGE,
      },
      { wantAck: false },
    );
    await tick(1_000);
    expect(bob.board.get(alice.client.myNodeNum)).toBeUndefined();
  });
});

async function zoneOnlyAlice() {
  const c = await club();
  c.alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
  await tick(1_000);
  const sender = new ZonePresenceSender(c.alice.ctx, { checkIns: c.alice.checkIns });
  const presences = () => onAir(c.air, AppMessageType.ZonePresence);
  return { ...c, sender, presences };
}

const { dwellMs, keepAliveMs } = CORE_CONFIG.zonePresence;

const ridge = { propertyId: NORTH_FARM, zoneId: RIDGE };

const creek = { propertyId: NORTH_FARM, zoneId: CREEK_BOTTOM };

describe('ZonePresence: dwell and keep-alive', () => {
  it('a new zone is said only after 30 s and two fixes, whichever is later', async () => {
    const { alice, sender, presences } = await zoneOnlyAlice();
    sender.fix(ridge);
    await tick(dwellMs - SECOND_MS);
    expect(presences()).toHaveLength(0);
    // 30 s passed, but only one fix: nothing.
    await tick(2 * SECOND_MS);
    expect(presences()).toHaveLength(0);
    sender.fix(ridge);
    await tick(500);
    expect(presences()).toEqual([
      expect.objectContaining({ propertyId: NORTH_FARM, zoneId: RIDGE }),
    ]);
    expect(alice.checkIns.current?.where).toEqual(ridge);

    // Two quick fixes in a new zone: said at 30 s, not before.
    sender.fix(creek);
    await tick(5 * SECOND_MS);
    sender.fix(creek);
    await tick(20 * SECOND_MS);
    expect(presences()).toHaveLength(1);
    await tick(6 * SECOND_MS);
    expect(presences()).toHaveLength(2);
    expect(presences()[1]).toMatchObject(creek);
    sender.dispose();
  });

  it('walking a zone line (flapping between two zones) says nothing', async () => {
    const { sender, presences } = await zoneOnlyAlice();
    for (let i = 0; i < 12; i++) {
      sender.fix(i % 2 ? creek : ridge);
      await tick(10 * SECOND_MS);
    }
    expect(presences()).toHaveLength(0);
    sender.dispose();
  });
});

describe('ZonePresence: dwell and keep-alive', () => {
  it('a keep-alive every 10 min with a fix; none after 10 min without one', async () => {
    const { sender, presences } = await zoneOnlyAlice();
    await tick(keepAliveMs - SECOND_MS);
    expect(presences()).toHaveLength(0);
    await tick(2 * SECOND_MS);
    expect(presences()).toEqual([expect.objectContaining(creek)]);
    // No fix for longer than the keep-alive: nothing, so others see the zone go stale.
    await tick(keepAliveMs);
    expect(presences()).toHaveLength(1);
    await tick(keepAliveMs);
    expect(presences()).toHaveLength(1);
    // A fix again: the next keep-alive goes out.
    sender.fix(creek);
    await tick(keepAliveMs);
    expect(presences()).toHaveLength(2);
    sender.dispose();
  });

  it('with locate, the phone looks where it is every 15 s while zone only, and stops after', async () => {
    const c = await club();
    c.alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(1_000);
    const locate = jest.fn(async () => ridge);
    const sender = new ZonePresenceSender(c.alice.ctx, { checkIns: c.alice.checkIns, locate });
    const { fixEveryMs } = CORE_CONFIG.zonePresence;
    await tick(dwellMs + 2 * fixEveryMs);
    expect(onAir(c.air, AppMessageType.ZonePresence)).toEqual([expect.objectContaining(ridge)]);
    c.alice.checkIns.checkOut();
    await tick(1_000);
    const asked = locate.mock.calls.length;
    await tick(4 * fixEveryMs);
    expect(locate).toHaveBeenCalledTimes(asked);
    sender.dispose();
  });
});

describe('ZonePresence: dwell and keep-alive', () => {
  it('nothing at all under exact sharing, or once checked out', async () => {
    const { alice, sender, presences } = await zoneOnlyAlice();
    alice.privacy.setShowExact(true);
    await tick(1_000);
    sender.fix(ridge);
    await tick(2 * keepAliveMs);
    sender.fix(ridge);
    await tick(dwellMs);
    expect(presences()).toHaveLength(0);
    alice.privacy.setShowExact(false);
    await tick(1_000);
    alice.checkIns.checkOut();
    await tick(2 * keepAliveMs);
    expect(presences()).toHaveLength(0);
    sender.dispose();
  });
});
