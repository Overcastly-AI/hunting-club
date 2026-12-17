// The party service's radio profile checks, a refused radio heard again, and a left party's
// channels already gone from the radio.

import { generatePartyChannelSet } from '@huntclub/mesh';
import { collect, seededRandom, tick } from '@huntclub/mesh/testing';
import { HOUR_MS, MINUTE_MS } from '../config';
import { PARTY_MEMBER_GONE_MS } from '../party';
import { PartyService } from '../partyService';
import { MemoryPartyStore } from '../partyStore';
import { applyChannelSet } from '../radioChannels';
import { party, savedParty, settle } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { fourHunters } from '../testing/partyServiceFixtures';

fakeTimersFromT0();

const OTHER = generatePartyChannelSet({ random: seededRandom(0x07e4), name: 'Other' });

describe('the party on the radio', () => {
  it('is on it once joined (nothing to write), and is missed once the radio loses it', async () => {
    const { hunters } = await fourHunters();
    const [a, b, c] = hunters;
    expect(c!.party.radioHasParty()).toBe(true);
    await settle(a!.party.create());
    await settle(b!.party.join(a!.party.qrLink()!));
    for (const h of [a!, b!]) {
      expect(h.party.radioHasParty()).toBe(true);
      expect(h.party.profileWrite()).toBe('none');
      expect(h.party.radioMatchesProfile()).toBe(true);
    }
    expect(b!.party.profileWrite({ sharingLocation: true })).toBe('precision');

    await settle(applyChannelSet(b!.client, OTHER));
    expect(b!.party.radioHasParty()).toBe(false);
    expect(b!.party.profileWrite()).toBe('reboot');
    await settle(b!.party.applyProfile());
    expect(b!.party.radioHasParty()).toBe(true);
    // A free party has no club channels to change.
    expect(() => b!.party.setClubChannelSet(OTHER)).toThrow('A party outside a club');
  });

  it('inside a club: the party next to the club’s channel, nothing to write once started', async () => {
    const { phones } = await party({ size: 2, separateChannels: true });
    const p = phones[0]!;
    const club = generatePartyChannelSet({ random: seededRandom(0xc1ab), name: 'Club' });
    await settle(applyChannelSet(p.client, club));
    const service = new PartyService(p.ctx, {
      store: new MemoryPartyStore(),
      clubChannelSet: club,
    });
    expect(service.profileWrite()).toBe('none');
    await settle(service.create());
    expect(service.radioHasParty()).toBe(true);
    expect(service.profileWrite()).toBe('none');
    expect(service.profileWrite({ sharingLocation: true })).toBe('precision');
  });
});

describe('a refused radio', () => {
  it('heard again while the party is full says nothing new; with room, it joins, first heard as refused', async () => {
    const { hunters } = await fourHunters();
    const [a, b, c, d] = hunters;
    await settle(a!.party.create());
    await settle(b!.party.join(a!.party.qrLink()!));
    await settle(c!.party.join(a!.party.qrLink()!));
    d!.radio.channels[0] = a!.radio.channels[0];
    d!.client.sendText('hello?');
    await tick(1_000);
    const refusedAt = a!.party.current!.refused[0]!.firstHeard;
    const changes = collect(a!.party, 'change');
    d!.client.sendText('anyone?');
    await tick(MINUTE_MS);
    expect(changes).toEqual([]);
    expect(a!.party.current!.refused[0]).toMatchObject({ firstHeard: refusedAt });
    expect(a!.party.current!.refused[0]!.lastHeard).toBeGreaterThan(refusedAt);

    // Bob and Carol go quiet until they are gone: room for Dave.
    await tick(PARTY_MEMBER_GONE_MS + HOUR_MS);
    d!.client.sendText('back');
    await tick(1_000);
    const view = a!.party.current!;
    expect(view.refused).toEqual([]);
    expect(view.overCapacity).toBe(false);
    expect(view.members.find((m) => m.node === d!.client.myNodeNum)).toMatchObject({
      firstHeard: refusedAt,
      isCurrent: true,
    });
    expect((await a!.store.load())!.members.map((m) => m.node)).toContain(d!.client.myNodeNum);
  });
});

describe('a party left, kept as leaving', () => {
  it('whose channels the radio no longer holds is forgotten at the next setup, the radio untouched', async () => {
    const { phones } = await party({ size: 2, separateChannels: true });
    const p = phones[0]!;
    const own = p.radio.channels[0]!.settings!.psk;
    const store = new MemoryPartyStore(savedParty(OTHER, { leaving: true }));
    const service = new PartyService(p.ctx, { store });
    expect(await service.restore()).toBeNull();
    expect(service.leavePending).toBe(true);
    expect(service.profileWrite()).toBe('none');

    await settle(service.applyProfile());
    expect(service.leavePending).toBe(false);
    expect(await store.load()).toBeNull();
    expect(p.radio.channels[0]!.settings!.psk).toEqual(own);
  });
});
