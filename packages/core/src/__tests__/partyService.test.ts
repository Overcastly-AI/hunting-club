import { CheckInMode, decodeJoinUrl } from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { FREE_PARTY_MAX_MEMBERS, PartyFullError } from '../party';
import { PartyService } from '../partyService';
import { SOLO_CHANNEL_NAME } from '../partyTypes';
import { MINUTE_MS } from '../config';
import { settle, type Phone } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { fourHunters } from '../testing/partyServiceFixtures';

fakeTimersFromT0();

const nodesOf = (h: Phone & { party: PartyService }) =>
  h.party.current!.members.map((m) => m.node).sort();

describe('party lifecycle', () => {
  it('create → two others join by QR → everyone knows the roster; the QR hides when full', async () => {
    const { hunters } = await fourHunters();
    const [a, b, c] = hunters;
    const created = await settle(a!.party.create());
    expect(created).toMatchObject({ role: 'creator', size: 1, isFull: false, members: [] });
    expect(a!.radio.channels[0]!.settings!.psk).toHaveLength(32);
    // Not checked in: the party channel shares no positions yet (spec: only while checked in).
    expect(a!.radio.channels[0]!.settings!.moduleSettings?.positionPrecision).toBe(0);

    const qr = a!.party.qrLink()!;
    expect(qr.startsWith('huntclub://join?cs=')).toBe(true);
    const joinedB = await settle(b!.party.join(qr));
    expect(joinedB).toMatchObject({ id: created.id, role: 'member', size: 2 });
    expect(nodesOf(b!)).toEqual([a!.client.myNodeNum]);
    expect(nodesOf(a!)).toEqual([b!.client.myNodeNum]);

    // Carol scans the web form of the same code.
    await settle(c!.party.join(a!.party.qrLink('web')!));
    for (const h of [a!, b!, c!]) {
      expect(h.party.current).toMatchObject({
        id: created.id,
        size: FREE_PARTY_MAX_MEMBERS,
        isFull: true,
      });
    }
    expect(nodesOf(a!)).toEqual([b!.client.myNodeNum, c!.client.myNodeNum].sort());
    expect(a!.party.qrLink()).toBeNull();
    expect(b!.party.qrLink()).toBeNull();
    // Names come from node info.
    expect(a!.party.current!.members.every((m) => m.name)).toBe(true);
  });
});

describe('party lifecycle', () => {
  it('a 4th radio with an old QR code is refused and moved off the channel; the others are told', async () => {
    const { hunters, air } = await fourHunters();
    const [a, b, c, d] = hunters;
    await settle(a!.party.create());
    const oldQr = a!.party.qrLink()!; // a screenshot taken before the party filled up
    await settle(b!.party.join(oldQr));
    await settle(c!.party.join(oldQr));
    const over = collect(a!.party, 'overCapacity');
    const left = collect(d!.party, 'left');

    await expect(settle(d!.party.join(oldQr))).rejects.toThrow(PartyFullError);
    // Said as a refused join: Dave was never in it (his check-in, if any, stays).
    expect(left).toEqual([{ id: a!.party.current!.id, refused: true }]);
    expect(d!.party.current).toBeNull();
    expect(await d!.store.load()).toBeNull();
    expect(d!.radio.channels[0]!.settings!.name).toBe(SOLO_CHANNEL_NAME);
    expect(over).toHaveLength(1);
    expect(over[0]).toMatchObject({ size: 3, isFull: true, overCapacity: true });
    expect(over[0]!.refused.map((m) => m.node)).toEqual([d!.client.myNodeNum]);

    // Dave is never on anyone's roster, and is not saved with the party.
    for (const h of [a!, b!, c!]) {
      expect(h.party.current).toMatchObject({ size: 3 });
      expect(nodesOf(h)).not.toContain(d!.client.myNodeNum);
    }
    expect((await a!.store.load())!.members.map((m) => m.node)).not.toContain(d!.client.myNodeNum);

    // Dave can no longer be heard on the party channel: Alice's text reaches B and C only.
    const before = air.log.length;
    const atDave = collect(d!.client, 'text');
    a!.client.sendText('Dave, are you there?');
    await tick(1000);
    expect(air.log.length).toBeGreaterThan(before);
    expect(atDave).toEqual([]);
  });
});

describe('party lifecycle', () => {
  it('a stock client with the key is refused once, however often it is heard', async () => {
    const { hunters } = await fourHunters();
    const [a, b, c, d] = hunters;
    await settle(a!.party.create());
    await settle(b!.party.join(a!.party.qrLink()!));
    await settle(c!.party.join(a!.party.qrLink()!));
    const over = collect(a!.party, 'overCapacity');

    // Dave's radio gets the party channel some other way (not through the app).
    d!.radio.channels[0] = a!.radio.channels[0];
    for (let i = 0; i < 2; i++) {
      d!.client.sendText('hello?');
      await tick(1000);
    }

    expect(over).toHaveLength(1);
    expect(a!.party.current).toMatchObject({ size: 3, overCapacity: true });
    expect(a!.party.current!.refused.map((m) => m.node)).toEqual([d!.client.myNodeNum]);
    expect(nodesOf(a!)).toEqual([b!.client.myNodeNum, c!.client.myNodeNum].sort());
  });

  it('a direct message from a radio outside the party never puts it on the roster', async () => {
    const { hunters } = await fourHunters();
    const [a, b, , d] = hunters;
    await settle(a!.party.create());
    await settle(b!.party.join(a!.party.qrLink()!));
    const atA = collect(a!.client, 'text');

    // Dave's radio met Alice's before (it holds her public key) and is on the party's frequency
    // slot (same channel name), but on its own key.
    d!.radio.channels[0]!.settings!.name = a!.radio.channels[0]!.settings!.name;
    d!.client.sendText('Anyone near the creek?', { to: a!.client.myNodeNum, wantAck: true });
    await tick(1000);

    expect(atA).toEqual([
      expect.objectContaining({ from: d!.client.myNodeNum, isDirect: true, channel: 0 }),
    ]);
    expect(nodesOf(a!)).toEqual([b!.client.myNodeNum]);
    expect(a!.party.current).toMatchObject({ size: 2, overCapacity: false });
  });
});

describe('party lifecycle', () => {
  it('members learned from check-ins and positions too, and last-heard is kept', async () => {
    const { hunters } = await fourHunters();
    const [a, b] = hunters;
    await settle(a!.party.create());
    await settle(b!.party.join(a!.party.qrLink()!));
    const firstHeard = a!.party.current!.members[0]!.lastHeard;
    await tick(10 * MINUTE_MS);
    b!.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(1000);
    expect(a!.party.current!.members[0]!.lastHeard).toBeGreaterThan(firstHeard);
    expect(a!.party.current!.members[0]!.firstHeard).toBe(firstHeard);
  });

  it("a member's battery comes from their radio's latest telemetry, with when it arrived", async () => {
    const { hunters } = await fourHunters();
    const [a, b] = hunters;
    await settle(a!.party.create());
    await settle(b!.party.join(a!.party.qrLink()!));
    expect(a!.party.current!.members[0]).not.toHaveProperty('batteryLevel');

    const sentAt = Date.now();
    a!.radio.injectTelemetry(b!.client.myNodeNum, { batteryLevel: 64 });
    await tick(1000);
    expect(a!.party.current!.members[0]).toMatchObject({ batteryLevel: 64, batteryAt: sentAt });
  });

  it('persists through the store port and restores after an app restart', async () => {
    const { hunters } = await fourHunters();
    const [a, b] = hunters;
    await settle(a!.party.create());
    await settle(b!.party.join(a!.party.qrLink()!));
    const saved = (await a!.store.load())!;
    expect(saved).toMatchObject({ role: 'creator', channelIndex: 0 });
    expect(saved.members.map((m) => m.node)).toEqual([b!.client.myNodeNum]);
    // The stored link carries the same channel as the radio.
    expect(decodeJoinUrl(saved.joinLink).channelSet.settings[0]!.psk).toEqual(
      a!.radio.channels[0]!.settings!.psk,
    );

    a!.party.dispose();
    const restarted = new PartyService(a!.ctx, { store: a!.store });
    const restored = await restarted.restore();
    expect(restored).toMatchObject({ id: saved.id, size: 2 });
    expect(restarted.qrLink()).toBe(a!.party.qrLink());
  });
});
