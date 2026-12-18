// LeftParty (partyLeaving.ts) on its own: leaving a party, and a left party's channels on the radio.

import { generatePartyChannelSet } from '@huntclub/mesh';
import { seededRandom } from '@huntclub/mesh/testing';
import { PartyError, SOLO_CHANNEL_NAME } from '../partyTypes';
import { party, savedParty, settle, unlinked } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { partyParts } from '../testing/partyServiceFixtures';

fakeTimersFromT0();

const PARTY = generatePartyChannelSet({ random: seededRandom(21) });
const saved = savedParty(PARTY);

/** Alice in a party whose channels her radio holds. */
async function aliceInParty() {
  const phone = (await party({ size: 2, separateChannels: true })).phones[0]!;
  const parts = partyParts(phone);
  await settle(parts.radio.applyProfile(saved, {}));
  parts.roster.hold({ ...saved });
  return { phone, ...parts, events: () => parts.emitted.map((e) => e.event) };
}

describe('LeftParty, leaving', () => {
  it('needs a party', async () => {
    const { phones } = await party({ size: 2 });
    const { left } = partyParts(phones[0]!);
    await expect(left.leave({ refused: false })).rejects.toEqual(
      new PartyError('not-in-party', 'Not in a party'),
    );
  });

  it('says it left, then moves the radio to its own channel and forgets the party', async () => {
    const { phone, left, roster, store, emitted } = await aliceInParty();
    expect(left.onRadio).toBe(false);
    await settle(left.leave({ refused: true }));
    expect(emitted).toEqual([
      { event: 'left', payload: { id: saved.id, refused: true } },
      { event: 'change', payload: null },
    ]);
    expect(roster.party).toBeNull();
    expect(phone.radio.channels[0]!.settings!.name).toBe(SOLO_CHANNEL_NAME);
    expect(left.isPending).toBe(false);
    expect(await store.load()).toBeNull();
  });

  it('with the radio away, keeps the party saved as leaving until the radio moves off it', async () => {
    const { phone, left, store, radio } = await aliceInParty();
    await phone.client.close();
    await settle(left.leave({ refused: false }));
    expect(left.isPending).toBe(true);
    expect(await store.load()).toEqual({ ...saved, leaving: true });
    expect(radio.holds(saved)).toBe(true);
  });
});

describe('LeftParty, kept', () => {
  it('is pending only for a party saved as leaving, and on the radio while it holds its channels', async () => {
    const { left, store } = await aliceInParty();
    left.restore(saved);
    expect(left.isPending).toBe(false);
    left.restore(null);
    expect(left.isPending).toBe(false);
    left.restore({ ...saved, leaving: true });
    expect(left.isPending).toBe(true);
    expect(left.onRadio).toBe(true);
    left.replaced();
    expect(left.isPending).toBe(false);
    expect(left.onRadio).toBe(false);
    await left.moveOff();
    await left.forget();
    expect(store.saves).toBe(0);
  });

  it('moves the radio off it when linked and holding it, else only forgets it', async () => {
    const { phone, left, store } = await aliceInParty();
    await store.save({ ...saved, leaving: true });
    left.restore({ ...saved, leaving: true });
    await settle(left.moveOff());
    expect(phone.radio.channels[0]!.settings!.name).toBe(SOLO_CHANNEL_NAME);
    expect(await store.load()).toBeNull();

    const own = phone.radio.channels[0]!.settings!.psk;
    left.restore({ ...saved, leaving: true });
    await settle(left.moveOff());
    expect(left.isPending).toBe(false);
    expect(phone.radio.channels[0]!.settings!.psk).toEqual(own);
  });

  it('not linked: the move fails and the party stays kept for the next connect', async () => {
    const { phone } = await aliceInParty();
    await phone.client.close();
    const { left } = partyParts(unlinked(phone));
    left.restore({ ...saved, leaving: true });
    await expect(settle(left.moveOff())).rejects.toBeInstanceOf(Error);
    expect(left.isPending).toBe(true);
  });
});
