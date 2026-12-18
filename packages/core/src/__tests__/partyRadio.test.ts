// PartyRadio (partyRadio.ts) on its own: the party's channels on our radio.

import { encodeJoinUrl, generatePartyChannelSet, type ChannelSet } from '@huntclub/mesh';
import { seededRandom } from '@huntclub/mesh/testing';
import { CLUB_PARTY_CHANNEL, PartyError, SOLO_CHANNEL_NAME } from '../partyTypes';
import { applyChannelSet } from '../radioChannels';
import { party, savedParty, settle } from '../testing/party';
import { fakeTimersFromT0 } from '../testing/clock';
import { partyParts } from '../testing/partyServiceFixtures';

fakeTimersFromT0();

const PARTY = generatePartyChannelSet({ random: seededRandom(11) });
const CLUB = generatePartyChannelSet({ random: seededRandom(12), name: 'Club' });

/** A phone's radio, with the party's channels written by PartyRadio; `club`: inside that club. */
async function radioOf(club?: ChannelSet) {
  const { phones } = await party({ size: 2, separateChannels: true });
  const p = phones[0]!;
  if (club) await settle(applyChannelSet(p.client, club));
  const { radio } = partyParts(p, club ? { clubChannelSet: club } : {});
  return { p, radio, psk: (i: number) => p.radio.channels[i]?.settings?.psk };
}

describe('PartyRadio, free', () => {
  it('puts a party on the primary channel, then our own private one in its place', async () => {
    const { radio, psk, p } = await radioOf();
    const saved = savedParty(PARTY);
    expect(radio.partyChannel).toBe(0);
    expect(radio.clubChannelSet).toBeUndefined();
    expect(radio.hasParty(null)).toBe(true);
    expect(radio.hasParty(saved)).toBe(false);
    expect(radio.profileWrite(saved, {})).toBe('reboot');

    await settle(radio.applyProfile(saved, {}));
    expect(psk(0)).toEqual(PARTY.settings[0]!.psk);
    expect(radio.hasParty(saved)).toBe(true);
    expect(radio.holds(saved)).toBe(true);
    expect(radio.profileWrite(saved, {})).toBe('none');
    expect(radio.shareable(PARTY)).toBe(PARTY);

    await settle(radio.provisionOwn());
    expect(radio.holds(saved)).toBe(false);
    expect(p.radio.channels[0]!.settings!.name).toBe(SOLO_CHANNEL_NAME);
    // With no party and no club: the channels the radio has.
    expect(radio.profileWrite(null, {})).toBe('none');
    await settle(radio.applyProfile(null, {}));
    expect(p.radio.channels[0]!.settings!.name).toBe(SOLO_CHANNEL_NAME);
  });

  it('takes any party outside a club, and has no club channels to change', async () => {
    const { radio } = await radioOf();
    expect(
      radio.joinRefusal(
        encodeJoinUrl({ channelSet: PARTY, target: { kind: 'party', partyId: 'x' } }),
      ),
    ).toBeNull();
    expect(() => radio.setClubChannelSet(CLUB)).toThrow(
      'A party outside a club has no club channels',
    );
  });

  it('says why the radio refused the settings as a PartyError', async () => {
    const { radio, p } = await radioOf();
    p.radio.queueStatusRes = 1;
    const refused = settle(radio.provision(PARTY));
    await expect(refused).rejects.toBeInstanceOf(PartyError);
    await expect(refused).rejects.toMatchObject({ code: 'radio-rejected' });
  });
});

describe('PartyRadio, when the client closes', () => {
  it('says the radio is not connected when the client closes mid-write, and tries no more', async () => {
    const { radio, p } = await radioOf();
    const before = p.radio.adminLog.length;
    const closed = radio.provision(PARTY);
    await p.client.close();
    await expect(settle(closed)).rejects.toMatchObject({ code: 'radio-not-connected' });
    expect(p.radio.adminLog.length).toBe(before);
  });
});

describe('PartyRadio, in a club', () => {
  it('puts a party next to the club’s channel, the club’s alone without one', async () => {
    const { radio, psk } = await radioOf(CLUB);
    const saved = savedParty(PARTY, { channelIndex: CLUB_PARTY_CHANNEL });
    expect(radio.partyChannel).toBe(CLUB_PARTY_CHANNEL);
    await settle(radio.applyProfile(saved, {}));
    expect(psk(0)).toEqual(CLUB.settings[0]!.psk);
    expect(psk(CLUB_PARTY_CHANNEL)).toEqual(PARTY.settings[0]!.psk);
    expect(radio.hasParty(saved)).toBe(true);
    expect(radio.profileWrite(saved, {})).toBe('none');

    await settle(radio.applyProfile(null, {}));
    expect(psk(0)).toEqual(CLUB.settings[0]!.psk);
    expect(radio.hasParty(saved)).toBe(false);
    await settle(radio.provisionOwn());
    expect(psk(0)).toEqual(CLUB.settings[0]!.psk);
  });

  it('refuses a free party’s code, pins the club’s slot in a code, and takes the club’s new key', async () => {
    const { radio } = await radioOf(CLUB);
    const free = encodeJoinUrl({
      channelSet: generatePartyChannelSet({ random: seededRandom(0xf4ee) }),
      target: { kind: 'party', partyId: 'free' },
    });
    expect(radio.joinRefusal(free)).toEqual(
      new PartyError('outside-club', 'In a club, a party starts from this phone'),
    );
    expect(
      radio.joinRefusal(
        encodeJoinUrl({
          channelSet: CLUB,
          target: { kind: 'club', clubId: 'c', inviteToken: 't' },
        }),
      ),
    ).toBeNull();
    expect(radio.joinRefusal('not a code')).toBeNull();
    expect(radio.shareable(PARTY)).not.toBe(PARTY);

    const reset = generatePartyChannelSet({ random: seededRandom(13), name: 'Club' });
    radio.setClubChannelSet(reset);
    expect(radio.clubChannelSet).toBe(reset);
  });
});
