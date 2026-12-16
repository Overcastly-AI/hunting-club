// Party members whose radios have gone quiet: left out of the cap, the size and "Delivered to N of
// M" on every phone, and removable from the list.

import { collect, tick } from '@huntclub/mesh/testing';
import { HOUR_MS } from '../config';
import { FREE_PARTY_MAX_MEMBERS, PARTY_MEMBER_GONE_MS } from '../party';
import { settle } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { fourHunters } from '../testing/partyServiceFixtures';

fakeTimersFromT0();

type Hunters = Awaited<ReturnType<typeof fourHunters>>;
type Hunter = Hunters['hunters'][number];

/** Their radios' own NodeInfo broadcasts, every 2 h, until `ms` has passed (radios that are on). */
async function onAirFor(ms: number, ...on: Hunter[]) {
  for (let t = 0; t < ms; t += 2 * HOUR_MS) {
    on.forEach((h) => h.client.sendNodeInfo({ channel: 0 }));
    await tick(2 * HOUR_MS);
  }
  on.forEach((h) => h.client.sendNodeInfo({ channel: 0 }));
  await tick(1_000);
}

/** The radio is switched off (or carried out of range): nothing it sends reaches the others. */
const offAir = (air: Hunters['air'], h: Hunter) => air.radios.delete(h.radio);

const memberOf = (h: Hunter, other: Hunter) =>
  h.party.current!.members.find((m) => m.node === other.client.myNodeNum);

describe('a party member who has gone', () => {
  it('is left out of the cap on every phone, so the party takes someone else', async () => {
    const { hunters, air } = await fourHunters();
    const [a, b, c, d] = hunters as [Hunter, Hunter, Hunter, Hunter];
    await settle(a.party.create());
    await settle(b.party.join(a.party.qrLink()!));
    await settle(c.party.join(a.party.qrLink()!));
    expect(a.party.qrLink()).toBeNull();

    offAir(air, c);
    await onAirFor(PARTY_MEMBER_GONE_MS - HOUR_MS, a, b);
    // Not yet gone: still counted.
    expect(a.party.current).toMatchObject({ size: 3, isFull: true });
    await onAirFor(2 * HOUR_MS, a, b);
    for (const h of [a, b]) {
      expect(h.party.current).toMatchObject({ size: 2, isFull: false });
      expect(memberOf(h, c)).toMatchObject({ isCurrent: false });
      // Current members first, then the one gone.
      expect(h.party.current!.members.map((m) => m.isCurrent)).toEqual([true, false]);
    }

    await settle(d.party.join(a.party.qrLink()!));
    for (const h of [a, b, d]) {
      expect(h.party.current).toMatchObject({ size: FREE_PARTY_MAX_MEMBERS, isFull: true });
      expect(h.party.current!.overCapacity).toBe(false);
    }

    // Carol's radio is back on, with the party full again: refused the same way on every phone,
    // and off the list.
    air.attach(c.radio);
    const over = collect(a.party, 'overCapacity');
    c.client.sendText('Back at the truck');
    await tick(1_000);
    expect(over).toHaveLength(1);
    for (const h of [a, b]) {
      expect(h.party.current).toMatchObject({ size: 3, overCapacity: true });
      expect(memberOf(h, c)).toBeUndefined();
      expect(h.party.current!.refused.map((m) => m.node)).toEqual([c.client.myNodeNum]);
      expect((await h.store.load())!.members.map((m) => m.node)).not.toContain(c.client.myNodeNum);
    }
  });
});

describe('a party member who has gone', () => {
  it('comes back as a member when heard again while there is room', async () => {
    const { hunters, air } = await fourHunters();
    const [a, b] = hunters as [Hunter, Hunter];
    await settle(a.party.create());
    await settle(b.party.join(a.party.qrLink()!));
    offAir(air, b);
    await onAirFor(PARTY_MEMBER_GONE_MS, a);
    expect(a.party.current).toMatchObject({ size: 1 });

    air.attach(b.radio);
    b.client.sendText('Morning');
    await tick(1_000);
    expect(a.party.current).toMatchObject({ size: 2, overCapacity: false });
    expect(memberOf(a, b)).toMatchObject({ isCurrent: true });
  });
});

describe('Remove from party', () => {
  it('takes a member who has gone off the list, and never one still heard', async () => {
    const { hunters, air } = await fourHunters();
    const [a, b] = hunters as [Hunter, Hunter];
    await settle(a.party.create());
    await settle(b.party.join(a.party.qrLink()!));
    const bob = b.client.myNodeNum;
    await expect(a.party.remove(bob)).rejects.toMatchObject({ code: 'member-still-heard' });
    expect(memberOf(a, b)).toBeDefined();

    offAir(air, b);
    await onAirFor(PARTY_MEMBER_GONE_MS, a);
    const changes = collect(a.party, 'change');
    await a.party.remove(bob);
    expect(a.party.current!.members).toEqual([]);
    expect(changes.at(-1)).toMatchObject({ members: [], size: 1 });
    expect((await a.store.load())!.members).toEqual([]);
    // Someone not on the list: nothing to do.
    await expect(a.party.remove(bob)).resolves.toBeUndefined();

    // Bob's radio heard again joins again: there is room.
    air.attach(b.radio);
    b.client.sendText('Back');
    await tick(1_000);
    expect(memberOf(a, b)).toMatchObject({ isCurrent: true });
  });

  it('needs a party', async () => {
    const { hunters } = await fourHunters();
    await expect(hunters[0]!.party.remove(1)).rejects.toMatchObject({ code: 'not-in-party' });
  });
});
