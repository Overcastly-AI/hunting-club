// The party service: leaving, reprovisioning, restoring, and the changes it refuses.

import { ChannelUrlError, encodeJoinUrl, generatePartyChannelSet } from '@huntclub/mesh';
import { collect, seededRandom, tick } from '@huntclub/mesh/testing';
import { PartyService } from '../partyService';
import { PartyError, SOLO_CHANNEL_NAME } from '../partyTypes';
import { MemoryPartyStore } from '../partyStore';
import { applyChannelSet } from '../radioChannels';
import { party, savedParty, settle } from '../testing/party';

import { fakeTimersFromT0 } from '../testing/clock';

import { fourHunters } from '../testing/partyServiceFixtures';

fakeTimersFromT0();

describe('party lifecycle', () => {
  it('leave(): radio moves to a fresh private channel, store cleared, the party no longer reaches us', async () => {
    const { hunters } = await fourHunters();
    const [a, b] = hunters;
    await settle(a!.party.create());
    await settle(b!.party.join(a!.party.qrLink()!));
    const partyKey = b!.radio.channels[0]!.settings!.psk;
    const changes = collect(b!.party, 'change');
    const left = collect(b!.party, 'left');

    const leaving = b!.party.leave();
    // Said at once, while the radio is still on the party's channel (a check-out still reaches it).
    expect(left).toEqual([{ id: a!.party.current!.id, refused: false }]);
    expect(b!.radio.channels[0]!.settings!.psk).toEqual(partyKey);
    await settle(leaving);
    expect(b!.party.current).toBeNull();
    expect(changes.at(-1)).toBeNull();
    expect(await b!.store.load()).toBeNull();
    expect(b!.radio.channels[0]!.settings!.psk).not.toEqual(partyKey);
    const atBob = collect(b!.client, 'text');
    a!.client.sendText('still here?');
    await tick(1000);
    expect(atBob).toEqual([]);
    // Bob can start or join another party now.
    await settle(b!.party.join(a!.party.qrLink()!));
    expect(b!.party.current?.id).toBe(a!.party.current!.id);
  });
});

describe('party lifecycle', () => {
  it("reprovision(): a radio left on another account's club channel goes back to the party's", async () => {
    const { hunters } = await fourHunters();
    const [a, b] = hunters;
    await settle(a!.party.create());
    await settle(b!.party.join(a!.party.qrLink()!));
    const partyKey = b!.radio.channels[0]!.settings!.psk;
    const clubKey = generatePartyChannelSet({ random: seededRandom(99), name: 'Club' });
    await settle(applyChannelSet(b!.client, clubKey));
    expect(b!.radio.channels[0]!.settings!.psk).toEqual(clubKey.settings[0]!.psk);

    await settle(b!.party.reprovision());
    expect(b!.radio.channels[0]!.settings!.psk).toEqual(partyKey);
    expect(b!.party.current?.id).toBe(a!.party.current!.id);
    // With no party: a fresh private channel, never the club's.
    await settle(b!.party.leave());
    await settle(applyChannelSet(b!.client, clubKey));
    await settle(b!.party.reprovision());
    expect(b!.radio.channels[0]!.settings!.psk).not.toEqual(clubKey.settings[0]!.psk);
    expect(b!.radio.channels[0]!.settings!.name).toBe(SOLO_CHANNEL_NAME);
  });

  it("restore(): a party saved on another slot moves to this service's slot at once", async () => {
    const { phones } = await party({ size: 2 });
    const ctx = phones[0]!.ctx;
    const partySet = generatePartyChannelSet({ random: seededRandom(5) });
    const clubSet = generatePartyChannelSet({ random: seededRandom(6), name: 'Club' });
    // Made inside a club this account no longer has: the party's channel was slot 1.
    const store = new MemoryPartyStore(savedParty(partySet, { channelIndex: 1 }));
    const free = new PartyService(ctx, { store });
    await free.restore();
    expect((await store.load())!.channelIndex).toBe(0);
    expect(store.saves).toBe(1);
    free.dispose();
    // Inside a club the party is the secondary slot; an up-to-date index is not re-saved.
    const inClub = new PartyService(ctx, { store, clubChannelSet: clubSet });
    await inClub.restore();
    expect((await store.load())!.channelIndex).toBe(1);
    await inClub.restore();
    expect(store.saves).toBe(2);
    inClub.dispose();
  });
});

describe('party lifecycle', () => {
  it('refuses club links, bad links, a second party, and actions without a radio', async () => {
    const { hunters } = await fourHunters();
    const [a, b] = hunters;
    const cs = generatePartyChannelSet({ random: seededRandom(1) });
    const club = encodeJoinUrl({
      channelSet: cs,
      target: { kind: 'club', clubId: 'c1', inviteToken: 't' },
    });
    await expect(b!.party.join(club)).rejects.toMatchObject({ code: 'club-link' });
    await expect(b!.party.join('https://example.com/nope')).rejects.toThrow(ChannelUrlError);
    await expect(b!.party.leave()).rejects.toMatchObject({ code: 'not-in-party' });

    await settle(a!.party.create());
    await expect(a!.party.create()).rejects.toMatchObject({ code: 'already-in-party' });
    const other = encodeJoinUrl({ channelSet: cs, target: { kind: 'party', partyId: 'other' } });
    await expect(a!.party.join(other)).rejects.toBeInstanceOf(PartyError);
    // Re-scanning our own party's code is a no-op.
    await expect(settle(a!.party.join(a!.party.qrLink()!))).resolves.toMatchObject({
      id: a!.party.current!.id,
    });

    b!.radio.dropLink();
    await expect(b!.party.create()).rejects.toMatchObject({ code: 'radio-not-connected' });
  });

  it('one change at a time', async () => {
    const { hunters } = await fourHunters();
    const first = hunters[0]!.party.create();
    await expect(hunters[0]!.party.create()).rejects.toMatchObject({ code: 'busy' });
    await settle(first);
  });

  it('a radio that rejects the settings surfaces an error', async () => {
    const { hunters } = await fourHunters();
    hunters[0]!.radio.queueStatusRes = 1;
    await expect(settle(hunters[0]!.party.create())).rejects.toMatchObject({
      code: 'radio-rejected',
    });
    expect(hunters[0]!.party.current).toBeNull();
  });
});
