// PartyRestore (partyRestore.ts) on its own: putting the saved party back.

import { generatePartyChannelSet } from '@huntclub/mesh';
import { seededRandom } from '@huntclub/mesh/testing';
import { MemoryPartyStore } from '../partyStore';
import { CLUB_PARTY_CHANNEL, PartyRestoreError } from '../partyTypes';
import { FailingPartyStore, party, savedParty } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { partyParts } from '../testing/partyServiceFixtures';

fakeTimersFromT0();

const PARTY = generatePartyChannelSet({ random: seededRandom(31) });
const CLUB = generatePartyChannelSet({ random: seededRandom(32), name: 'Club' });

async function restorerWith(
  store: MemoryPartyStore,
  opts: { inClub?: boolean; reportError?: (e: PartyRestoreError) => void } = {},
) {
  const { phones } = await party({ size: 2 });
  const parts = partyParts(phones[0]!, {
    store,
    ...(opts.inClub ? { clubChannelSet: CLUB } : {}),
    ...(opts.reportError ? { reportError: opts.reportError } : {}),
  });
  return { ...parts, changes: () => parts.emitted.filter((e) => e.event === 'change') };
}

describe('PartyRestore', () => {
  it('with nothing saved: no party, said and settled', async () => {
    const { restorer, changes } = await restorerWith(new MemoryPartyStore());
    expect(await restorer.restore()).toBeNull();
    await expect(restorer.restored).resolves.toBeNull();
    expect(changes()).toEqual([{ event: 'change', payload: null }]);
  });

  it('puts the saved party back at our slot, saving it there', async () => {
    const store = new MemoryPartyStore(savedParty(PARTY));
    const { restorer, roster, changes } = await restorerWith(store, { inClub: true });
    const view = await restorer.restore();
    expect(view).toMatchObject({ id: 'partyAAA' });
    expect(roster.party!.channelIndex).toBe(CLUB_PARTY_CHANNEL);
    expect((await store.load())!.channelIndex).toBe(CLUB_PARTY_CHANNEL);
    expect(store.saves).toBe(1);
    await expect(restorer.restored).resolves.toBe(view);
    expect(changes()).toEqual([{ event: 'change', payload: view }]);
  });

  it('a party saved as left is never current again: it waits for the radio to move off it', async () => {
    const store = new MemoryPartyStore(savedParty(PARTY, { leaving: true }));
    const { restorer, left, roster } = await restorerWith(store);
    expect(await restorer.restore()).toBeNull();
    expect(roster.party).toBeNull();
    expect(left.isPending).toBe(true);
  });
});

describe('PartyRestore, failing', () => {
  it('not read: no party, reported, `restored` rejects; a faulty reporter changes nothing', async () => {
    const reported: PartyRestoreError[] = [];
    const store = new FailingPartyStore('load', savedParty(PARTY));
    const { restorer, roster, changes } = await restorerWith(store, {
      reportError: (e) => {
        reported.push(e);
        throw new Error('reporter broke');
      },
    });
    expect(await restorer.restore()).toBeNull();
    expect(roster.party).toBeNull();
    expect(reported).toEqual([expect.objectContaining({ step: 'load' })]);
    await expect(restorer.restored).rejects.toBe(reported[0]);
    expect(changes()).toEqual([{ event: 'change', payload: null }]);
  });

  it('its new slot not saved: back at the new slot all the same, reported', async () => {
    const reported: PartyRestoreError[] = [];
    const store = new FailingPartyStore('save', savedParty(PARTY));
    const { restorer, roster } = await restorerWith(store, {
      inClub: true,
      reportError: (e) => reported.push(e),
    });
    expect(await restorer.restore()).toMatchObject({ id: 'partyAAA' });
    expect(roster.party!.channelIndex).toBe(CLUB_PARTY_CHANNEL);
    expect(reported).toEqual([expect.objectContaining({ step: 'save' })]);
  });
});
