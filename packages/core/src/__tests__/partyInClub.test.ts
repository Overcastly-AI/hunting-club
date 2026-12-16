// Parties inside a club (spec "Free vs Club": whole-club chat plus parties): the party
// is a secondary channel next to the club's primary, which it never disturbs, and has
// no size cap. Four club members over FakeAir.
import {
  AppMessageType,
  CheckInMode,
  Protobufs,
  decodeJoinUrl,
  encodeJoinUrl,
  frequencySlot,
  generatePartyChannelSet,
} from '@huntclub/mesh';

const { Channel } = Protobufs;
import { seededRandom, tick } from '@huntclub/mesh/testing';
import { CheckInBoard } from '../checkInBoard';
import { NO_PARTY, heardInParty } from '../heardIn';
import { PartyService } from '../partyService';
import { CLUB_PARTY_CHANNEL } from '../partyTypes';
import { MemoryPartyStore } from '../partyStore';
import { applyChannelSet, radioSlotFor } from '../radioChannels';
import { T0, party, settle } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

const CLUB = generatePartyChannelSet({ random: seededRandom(0xc1ab), name: 'Club' });
const clubKey = CLUB.settings[0]!.psk;

/**
 * Hunters whose radios already carry the club channel as primary: four, or three and (`outside`)
 * a friend's radio outside the club, on its own channel.
 */
async function clubPhones(withFriend: boolean) {
  const { phones } = await party({ size: 4, separateChannels: true });
  const friend = withFriend ? phones.pop()! : undefined;
  for (const p of phones) await settle(applyChannelSet(p.client, CLUB));
  const members = phones.map((p) => ({
    ...p,
    party: new PartyService(p.ctx, { store: new MemoryPartyStore(), clubChannelSet: CLUB }),
  }));
  const outside = friend && {
    ...friend,
    party: new PartyService(friend.ctx, { store: new MemoryPartyStore() }),
  };
  return { members, outside };
}

const clubMembers = async () => (await clubPhones(false)).members;

/** Three club members and a friend outside the club. */
async function clubAndFriend() {
  const { members, outside } = await clubPhones(true);
  return { a: members[0]!, b: members[1]!, outside: outside! };
}

/** A free party's Party QR code, started outside any club (its own frequency). */
const freePartyLink = () =>
  encodeJoinUrl({
    channelSet: generatePartyChannelSet({ random: seededRandom(0xf4ee) }),
    target: { kind: 'party', partyId: 'free1' },
  });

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

describe('a friend outside the club in a club party (the club’s frequency)', () => {
  it('pins the club’s slot in the Party QR code: the friend’s radio joins on it and is heard', async () => {
    const { a, outside } = await clubAndFriend();
    await settle(a.party.create());
    const link = decodeJoinUrl(a.party.qrLink()!);
    // US LongFast: "Club" picks slot 92, a free party's "Party" slot 6 (firmware's own hash).
    expect(radioSlotFor(a.client, CLUB)).toBe(92);
    expect(link.channelSet.loraConfig!.channelNum).toBe(92);

    await settle(outside.party.join(a.party.qrLink()!));
    expect(outside.radio.lora.channelNum).toBe(92);
    expect(outside.radio.airSlot).toBe(a.radio.airSlot);
    // Heard both ways: each roster has the other.
    expect(outside.party.current?.size).toBe(2);
    expect(a.party.current?.members.map((m) => m.node)).toEqual([outside.client.myNodeNum]);
    // The friend's own Party QR code keeps the club's slot for the next friend.
    expect(decodeJoinUrl(outside.party.qrLink()!).channelSet.loraConfig!.channelNum).toBe(92);
  });

  it('puts the friend’s radio back on the default slot when they leave', async () => {
    const { a, outside } = await clubAndFriend();
    await settle(a.party.create());
    await settle(outside.party.join(a.party.qrLink()!));
    await settle(outside.party.leave());
    expect(outside.radio.lora.channelNum).toBe(0);
    expect(outside.radio.airSlot).not.toBe(a.radio.airSlot);
  });

  it('keeps a club member’s radio on the club’s slot (nothing pinned)', async () => {
    const [a, b] = await clubMembers();
    await settle(a!.party.create());
    await settle(b!.party.join(a!.party.qrLink()!));
    for (const h of [a!, b!]) expect(h.radio.lora.channelNum).toBe(0);
    expect(frequencySlot(b!.radio.lora, 'Club')).toBe(92);
  });
});

describe('PartyService.joinRefusal (a scanned Party QR code, before the radio changes)', () => {
  it('refuses a free party in a club: it is on another frequency', async () => {
    const [a] = await clubMembers();
    expect(a!.party.joinRefusal(freePartyLink())).toMatchObject({
      name: 'PartyError',
      code: 'outside-club',
    });
  });

  it('takes a club party (this club’s or a friend’s pinned to it), and anything outside a club', async () => {
    const { a, b, outside } = await clubAndFriend();
    await settle(a.party.create());
    expect(b.party.joinRefusal(a.party.qrLink()!)).toBeNull();
    await settle(outside.party.join(a.party.qrLink()!));
    expect(b.party.joinRefusal(outside.party.qrLink()!)).toBeNull();
    expect(outside.party.joinRefusal(freePartyLink())).toBeNull();
  });

  it('is enforced by join(): the radio and the saved party stay as they were', async () => {
    const [a] = await clubMembers();
    const before = a!.radio.adminLog.length;
    await expect(settle(a!.party.join(freePartyLink()))).rejects.toMatchObject({
      name: 'PartyError',
      code: 'outside-club',
    });
    expect(a!.radio.adminLog).toHaveLength(before);
    expect(a!.party.current).toBeNull();
  });

  it('leaves a code that is no party’s to join', async () => {
    const [a] = await clubMembers();
    expect(a!.party.joinRefusal('https://example.com/menu')).toBeNull();
  });
});
