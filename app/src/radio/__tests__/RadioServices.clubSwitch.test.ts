// RadioServices after a user switch: the club channel follows the signed-in account.
import { CLUB_PARTY_CHANNEL, MemoryPartyStore } from '@huntclub/core';
import { party, savedParty } from '@huntclub/core/testing';
import { generatePartyChannelSet } from '@huntclub/mesh';
import { connectedMesh, seededRandom } from '@huntclub/mesh/testing';

import {
  clubChannelOf,
  radioServicesHooks,
  testClub,
  trackServices,
} from '../../test-utils/radioServices';
import { RadioServices } from '../RadioServices';
import {
  DEFAULT_SERVICES_OPTIONS,
  type RadioClub,
  type RadioServicesOptions,
} from '../radioServicesOptions';

radioServicesHooks();

const clubA = testClub({ clubId: '00000000-0000-4000-8000-0000000000a1' });
const clubB = testClub({
  clubId: '00000000-0000-4000-8000-0000000000b1',
  channelSet: generatePartyChannelSet({ random: seededRandom(7), name: 'Club' }),
});
const pskOf = (set: RadioClub['channelSet']) => set!.settings[0]!.psk;
/** A radio still on A's club channel, as account A left it. */
async function radioOnA(
  options: Partial<RadioServicesOptions>,
  channels = clubA.channelSet!.settings,
) {
  const { clients, radios } = await connectedMesh([{ nodeNum: 0x1234, channels }]);
  const provision = jest.spyOn(clients[0], 'provision');
  const s = new RadioServices(clients[0], { ...DEFAULT_SERVICES_OPTIONS, ...options });
  trackServices(s);
  /** Every primary key the services wrote to the radio (a plan built at its turn: as built). */
  const written = () =>
    provision.mock.calls.map(
      ([plan]) => (typeof plan === 'function' ? plan() : plan)?.channels[0]?.psk,
    );
  return { s, radio: radios[0], written };
}

describe('after a user switch (the club channel follows the signed-in account)', () => {
  it("A to B: B's club replaces A's on the radio, and A's key is never written", async () => {
    const { s, radio, written } = await radioOnA({
      club: clubB,
      hiddenClubChannels: [clubA.channelSet!],
    });
    expect(await clubChannelOf(s)).toBe('applied');
    expect(radio.channels[0]!.settings!.psk).toEqual(pskOf(clubB.channelSet));
    expect(written()).not.toContainEqual(pskOf(clubA.channelSet));
  });

  it("A to B with no club: A's channel comes off, only a party channel is used", async () => {
    const { s, radio, written } = await radioOnA({ hiddenClubChannels: [clubA.channelSet!] });
    expect(await clubChannelOf(s)).toBe('removed');
    expect(radio.channels[0]!.settings!.psk).not.toEqual(pskOf(clubA.channelSet));
    expect(written()).not.toContainEqual(pskOf(clubA.channelSet));
    expect(s.checkInRadio.audience).toBe('party');
    expect(s.chatRadio.segmentOfChannel(0)).toBe('party');
  });

  it("A comes back: A's club is used again (already on the radio)", async () => {
    const { s, radio, written } = await radioOnA({ club: clubA });
    expect(await clubChannelOf(s)).toBe('already');
    expect(radio.channels[0]!.settings!.psk).toEqual(pskOf(clubA.channelSet));
    expect(written()).toEqual([]);
    expect(s.checkInRadio.audience).toBe('club');
  });
});

/** A party made inside club A: its channel on slot 1, next to A's. */
const partySet = generatePartyChannelSet({ random: seededRandom(11), name: 'Party' });
const onA = [clubA.channelSet!.settings[0]!, ...partySet.settings];
const madeInA = () =>
  new MemoryPartyStore(savedParty(partySet, { channelIndex: CLUB_PARTY_CHANNEL }));

describe('after a user switch (the club channel follows the signed-in account)', () => {
  describe("a party made inside A (its channel on slot 1, next to A's)", () => {
    it.each([
      ['still on A and the party', onA, 'removed'],
      ['already on the party alone', partySet.settings, 'already'],
    ] as const)(
      "A to B with no club, radio %s: the party moves to slot 0 at once, A's key unused",
      async (_, channels, outcome) => {
        const partyStore = madeInA();
        const { s, radio, written } = await radioOnA(
          { hiddenClubChannels: [clubA.channelSet!], partyStore },
          channels,
        );
        expect(await clubChannelOf(s)).toBe(outcome);
        // No re-save by the hunter: restoring on the switch brought the index up to date.
        expect((await partyStore.load())!.channelIndex).toBe(0);
        expect(s.party.current?.id).toBe(savedParty(partySet).id);
        expect(radio.channels[0]!.settings!.psk).toEqual(pskOf(partySet));
        expect(written()).not.toContainEqual(pskOf(clubA.channelSet));
      },
    );
  });
});

describe('after a user switch (the club channel follows the signed-in account)', () => {
  describe("a party made inside A (its channel on slot 1, next to A's)", () => {
    it("A to B with B's own club: the radio holds B's club and the party, never A's key", async () => {
      const partyStore = madeInA();
      const { s, radio, written } = await radioOnA(
        { club: clubB, hiddenClubChannels: [clubA.channelSet!], partyStore },
        onA,
      );
      expect(await clubChannelOf(s)).toBe('applied');
      expect((await partyStore.load())!.channelIndex).toBe(CLUB_PARTY_CHANNEL);
      // One write: B's club on slot 0 and the party's channel on slot 1.
      expect(radio.channels[0]!.settings!.psk).toEqual(pskOf(clubB.channelSet));
      expect(radio.channels[CLUB_PARTY_CHANNEL]!.settings!.psk).toEqual(pskOf(partySet));
      expect(written()).toHaveLength(1);
      expect(written()).not.toContainEqual(pskOf(clubA.channelSet));
      expect([...radio.channels].map((c) => c?.settings?.psk).filter(Boolean)).not.toContainEqual(
        pskOf(clubA.channelSet),
      );
    });

    it("B's club and the party already on the radio: nothing is written", async () => {
      const { s, written } = await radioOnA(
        { club: clubB, hiddenClubChannels: [clubA.channelSet!], partyStore: madeInA() },
        [clubB.channelSet!.settings[0]!, ...partySet.settings],
      );
      expect(await clubChannelOf(s)).toBe('already');
      expect(written()).toEqual([]);
    });
  });
});

describe('after a user switch (the club channel follows the signed-in account)', () => {
  it('no club, radio on its party channel: the party channel is left alone', async () => {
    const { phones } = await party({ size: 2 });
    const client = phones[0]!.client;
    const before = client.channels.get(0)?.settings?.psk;
    const provision = jest.spyOn(client, 'provision');
    const s = new RadioServices(client, {
      ...DEFAULT_SERVICES_OPTIONS,
      hiddenClubChannels: [clubA.channelSet!],
    });
    trackServices(s);
    for (const p of phones) p.receipts.stop();
    expect(await clubChannelOf(s)).toBe('already');
    expect(provision).not.toHaveBeenCalled();
    expect(client.channels.get(0)?.settings?.psk).toEqual(before);
  });
});
