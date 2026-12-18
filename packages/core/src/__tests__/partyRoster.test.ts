// PartyRoster (partyRoster.ts) on its own: the party held and who is in it.

import { generatePartyChannelSet, type HeardEvent } from '@huntclub/mesh';
import { seededRandom } from '@huntclub/mesh/testing';
import { MINUTE_MS } from '../config';
import { PARTY_MEMBER_GONE_MS } from '../party';
import { PartyError } from '../partyTypes';
import { T0, party, savedParty, type Phone } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { partyParts } from '../testing/partyServiceFixtures';

fakeTimersFromT0();

const CHANNELS = generatePartyChannelSet({ random: seededRandom(3) });
const [B, C, D] = [0xb0b, 0xca401, 0xda7e];

const heardFrom = (from: number, extra: Partial<HeardEvent> = {}): HeardEvent => ({
  packetId: 1,
  from,
  to: 0xffffffff,
  channel: 0,
  rxTime: 0,
  rxSnr: 0,
  portnum: 1,
  ...extra,
});

/** Alice's roster, holding her saved party (free: three people at most). */
async function aliceHolds() {
  const { phones } = await party({ size: 2 });
  const alice = phones[0] as Phone;
  const parts = partyParts(alice);
  parts.roster.hold(savedParty(CHANNELS));
  const events = () => parts.emitted.map((e) => e.event);
  const nodes = () => parts.roster.current!.members.map((m) => m.node);
  return { alice, ...parts, events, nodes };
}

describe('PartyRoster', () => {
  it('holds nothing until given a party', async () => {
    const { phones } = await party({ size: 2 });
    const { roster } = partyParts(phones[0]!);
    expect(roster.party).toBeNull();
    expect(roster.current).toBeNull();
    roster.heard(heardFrom(B));
    await expect(roster.remove(B)).rejects.toEqual(
      new PartyError('not-in-party', 'Not in a party'),
    );
  });

  it('admits radios heard on the party channel while there is room, saving them', async () => {
    const { alice, roster, store, events, nodes } = await aliceHolds();
    roster.heard(heardFrom(alice.client.myNodeNum));
    roster.heard(heardFrom(B, { channel: 1 }));
    roster.heard(heardFrom(B, { pkiEncrypted: true }));
    expect(events()).toEqual([]);
    roster.heard(heardFrom(B));
    roster.heard(heardFrom(C));
    expect(nodes()).toEqual([B, C]);
    expect(events()).toEqual(['change', 'change']);
    expect(store.saves).toBe(2);
    expect(roster.current).toMatchObject({ size: 3, isFull: true, overCapacity: false });
  });

  it('saves a member’s last-heard at most every few minutes', async () => {
    const { roster, store } = await aliceHolds();
    roster.heard(heardFrom(B));
    jest.advanceTimersByTime(MINUTE_MS);
    roster.heard(heardFrom(B));
    expect(store.saves).toBe(1);
    jest.advanceTimersByTime(5 * MINUTE_MS);
    roster.heard(heardFrom(B));
    expect(store.saves).toBe(2);
    expect(roster.party!.members[0]!.lastHeard).toBe(T0 + 6 * MINUTE_MS);
  });

  it('refuses radios heard once full, telling the members once per radio', async () => {
    const { roster, events } = await aliceHolds();
    [B, C, D, D].forEach((node) => roster.heard(heardFrom(node)));
    expect(events()).toEqual(['change', 'change', 'change', 'overCapacity']);
    expect(roster.refusedCount).toBe(1);
    expect(roster.current!.refused.map((m) => m.node)).toEqual([D]);
  });
});

describe('PartyRoster, members gone', () => {
  it('a member gone makes room; back while full, it is refused and off the list', async () => {
    const { roster, nodes, events } = await aliceHolds();
    roster.heard(heardFrom(B));
    roster.heard(heardFrom(C));
    jest.advanceTimersByTime(PARTY_MEMBER_GONE_MS);
    roster.heard(heardFrom(B));
    roster.heard(heardFrom(D));
    expect(nodes()).toEqual([B, D, C]);
    roster.heard(heardFrom(C));
    expect(nodes()).toEqual([B, D]);
    expect(roster.current!.refused).toEqual([expect.objectContaining({ node: C, firstHeard: T0 })]);
    expect(events().at(-1)).toBe('overCapacity');
  });

  it('removes only a member gone, and forgets everything on leaving', async () => {
    const { roster, nodes } = await aliceHolds();
    roster.heard(heardFrom(B));
    roster.heard(heardFrom(C));
    await expect(roster.remove(B)).rejects.toEqual(
      new PartyError('member-still-heard', 'Their radio is still heard in the party'),
    );
    jest.advanceTimersByTime(PARTY_MEMBER_GONE_MS);
    await roster.remove(B);
    await roster.remove(0x404);
    expect(nodes()).toEqual([C]);
    roster.leave();
    expect(roster.party).toBeNull();
    expect(roster.refusedCount).toBe(0);
  });

  it('names members from the radio’s node DB', async () => {
    const { phones } = await party({ size: 2 });
    const [alice, bob] = phones as [Phone, Phone];
    const { roster } = partyParts(alice);
    roster.hold(savedParty(CHANNELS));
    roster.heard(heardFrom(bob.client.myNodeNum));
    const [member] = roster.current!.members;
    expect(member).toMatchObject({ node: bob.client.myNodeNum, isCurrent: true });
    expect(member!.name).toBe(alice.client.nodes.get(bob.client.myNodeNum)!.user!.longName);
    expect(roster.sizeOf(roster.party!, T0 + PARTY_MEMBER_GONE_MS)).toBe(1);
  });
});
