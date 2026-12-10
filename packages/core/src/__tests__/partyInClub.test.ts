// Parties inside a club (spec "Free vs Club": whole-club chat plus parties): the party
// is a secondary channel next to the club's primary, which it never disturbs, and has
// no size cap. Four club members over FakeAir.
import { AppMessageType, CheckInMode, Protobufs, generatePartyChannelSet } from '@huntclub/mesh';

const { Channel } = Protobufs;
import { seededRandom, tick } from '@huntclub/mesh/testing';
import { CheckInBoard } from '../checkIn';
import { CORE_CONFIG } from '../config';
import { NO_PARTY, heardInParty } from '../heardIn';
import { CLUB_PARTY_CHANNEL, PartyService } from '../partyService';
import { MemoryPartyStore } from '../partyStore';
import { applyChannelSet } from '../radioChannels';
import { T0, party } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

const CLUB = generatePartyChannelSet({ random: seededRandom(0xc1ab), name: 'Club' });
const clubKey = CLUB.settings[0]!.psk;

async function settle<T>(p: Promise<T>, ms = CORE_CONFIG.party.discoveryMs + 5_000): Promise<T> {
  let done = false;
  const out = p.finally(() => (done = true));
  out.catch(() => {});
  for (let t = 0; t < ms && !done; t += 1_000) await tick(1_000);
  return out;
}

/** Four hunters whose radios already carry the club channel as primary. */
async function clubMembers() {
  const { phones } = await party({ size: 4, separateChannels: true });
  for (const p of phones) await settle(applyChannelSet(p.client, CLUB));
  return phones.map((p) => ({
    ...p,
    party: new PartyService(p.ctx, { store: new MemoryPartyStore(), clubChannelSet: CLUB }),
  }));
}

it('creates and joins a club party on a secondary channel; the club channel stays primary', async () => {
  const [a, b, c, d] = await clubMembers();
  const created = await settle(a!.party.create());
  for (const h of [b!, c!, d!]) await settle(h.party.join(a!.party.qrLink()!));

  for (const h of [a!, b!, c!, d!]) {
    expect(h.radio.channels[0]!.settings!.psk).toEqual(clubKey);
    expect(h.radio.channels[0]!.role).toBe(Channel.Channel_Role.PRIMARY);
    expect(h.radio.channels[CLUB_PARTY_CHANNEL]!.role).toBe(Channel.Channel_Role.SECONDARY);
  }
  const partyKey = a!.radio.channels[CLUB_PARTY_CHANNEL]!.settings!.psk;
  expect(d!.radio.channels[CLUB_PARTY_CHANNEL]!.settings!.psk).toEqual(partyKey);
  expect(partyKey).not.toEqual(clubKey);

  // No cap inside a club: four people, the QR code still shows.
  expect(a!.party.current).toMatchObject({
    id: created.id,
    size: 4,
    isFull: false,
    overCapacity: false,
  });
  expect(a!.party.qrLink()).not.toBeNull();
});

it('leaving a club party keeps the club channel and drops only the party channel', async () => {
  const [a, b] = await clubMembers();
  await settle(a!.party.create());
  await settle(b!.party.join(a!.party.qrLink()!));
  await settle(b!.party.leave());
  expect(b!.party.current).toBeNull();
  expect(b!.radio.channels[0]!.settings!.psk).toEqual(clubKey);
  expect(b!.radio.channels[CLUB_PARTY_CHANNEL]!.role).toBe(Channel.Channel_Role.DISABLED);
});

it('notes what is heard on the party channel as the party’s, and the club channel’s as no party’s', async () => {
  const [a, b, c] = await clubMembers();
  const board = new CheckInBoard(a!.ctx, a!.party.partyOf);
  const created = await settle(a!.party.create());
  await settle(b!.party.join(a!.party.qrLink()!));
  // Carol checks in to the club; Bob's check-in comes on the party's channel (as a party member
  // outside the club, whose primary channel is the party's, sends it).
  c!.checkIns.checkIn({ mode: CheckInMode.Moving });
  b!.client.sendAppMessage(
    { type: AppMessageType.CheckIn, id: 5, sender: b!.client.myNodeNum, mode: CheckInMode.Moving },
    { channel: CLUB_PARTY_CHANNEL },
  );
  await tick(5_000);
  const [bob, carol] = [b!.client.myNodeNum, c!.client.myNodeNum];
  expect(board.get(carol)?.party).toBe(NO_PARTY);
  expect(board.get(bob)?.party).toBe(created.id);
  // A direct message's channel says nothing about the group.
  expect(a!.party.partyOf({ channel: CLUB_PARTY_CHANNEL, pkiEncrypted: true })).toBe(NO_PARTY);

  // Left: only the party's goes (what RadioServices does on 'left' in a club), and nothing heard
  // from here on is the old party's.
  await settle(a!.party.leave());
  expect(board.clear(heardInParty(created.id))).toEqual([bob]);
  expect(board.all.map((m) => m.node)).toEqual([carol]);
  expect(a!.party.partyOf({ channel: CLUB_PARTY_CHANNEL })).toBe(NO_PARTY);
  board.dispose();
});

it('takes the reset club key in place: the party stays on its secondary channel under it', async () => {
  const [a, b] = await clubMembers();
  await settle(a!.party.create());
  await settle(b!.party.join(a!.party.qrLink()!));
  const partyKey = b!.radio.channels[CLUB_PARTY_CHANNEL]!.settings!.psk;
  const reset = generatePartyChannelSet({ random: seededRandom(0x5e7), name: 'Club' });

  b!.party.setClubChannelSet(reset);
  await settle(b!.party.reprovision());
  expect(b!.radio.channels[0]!.settings!.psk).toEqual(reset.settings[0]!.psk);
  expect(b!.radio.channels[CLUB_PARTY_CHANNEL]!.settings!.psk).toEqual(partyKey);
  expect(b!.party.current?.size).toBe(2);

  // A free party has no club channels to change.
  const { phones } = await party({ size: 2 });
  const free = new PartyService(phones[0]!.ctx, { store: new MemoryPartyStore() });
  expect(() => free.setClubChannelSet(reset)).toThrow();
});

it('refuses to start or join a party in a club whose channels this phone lacks (audit R7)', async () => {
  const [a, b] = await clubMembers();
  await settle(a!.party.create());
  // b is in the club (on its channel) but never scanned the Club QR code on this phone.
  const noKey = new PartyService(b!.ctx, {
    store: new MemoryPartyStore(),
    clubChannelsMissing: true,
  });
  const refused = { name: 'PartyError', code: 'club-channels-missing' };

  await expect(settle(noKey.create())).rejects.toMatchObject(refused);
  await expect(settle(noKey.join(a!.party.qrLink()!))).rejects.toMatchObject(refused);
  // Nothing was written: the club keeps the primary channel.
  expect(b!.radio.channels[0]!.settings!.psk).toEqual(clubKey);
  expect(noKey.current).toBeNull();
});
