// RadioServices in a club: club check-in places, the board's stands, whole-club chat
// and the club channels put on the radio (over the mesh FakeRadio, no Bluetooth).
import { CLUB_PARTY_CHANNEL, NO_PARTY, unixSeconds } from '@huntclub/core';
import { T0, onAir } from '@huntclub/core/testing';
import { AppMessageType, CheckInMode } from '@huntclub/mesh';
import { connectedMesh, tick } from '@huntclub/mesh/testing';

import {
  clubChannelOf,
  radioServicesHooks,
  testClub,
  testServices,
  trackServices,
} from '../../test-utils/radioServices';
import { RadioServices } from '../RadioServices';
import { DEFAULT_SERVICES_OPTIONS } from '../radioServicesOptions';

radioServicesHooks();

it('switches every screen to the club: audience, grace time, places, board, chat', async () => {
  const { s } = await testServices(testClub());
  expect(s.checkInRadio).toMatchObject({
    audience: 'club',
    graceMinutes: 45,
    club: { stands: testClub().stands, zones: testClub().zones },
  });
  expect(s.safetyRadio.audience).toBe('club');
  expect(s.boardRadio.stands).toEqual(testClub().stands);
  expect(s.chatRadio.segmentOfChannel(0)).toBe('club');
  // A party inside the club is the secondary channel, for chat and harvest shares.
  expect(s.chatRadio.channelOf('club')).toBe(0);
  expect(s.chatRadio.channelOf('party')).toBe(CLUB_PARTY_CHANNEL);
  expect(s.chatRadio.segmentOfChannel(CLUB_PARTY_CHANNEL)).toBe('party');
  expect(s.harvestRadio.channelOf('party')).toBe(CLUB_PARTY_CHANNEL);
  expect(s.harvestRadio.audience).toBe('club');
});

it('logs a harvest in the club’s zones as cached on the phone; a free party has none', async () => {
  const { s } = await testServices(testClub());
  expect(s.harvestRadio.zones?.()).toEqual(testClub().zones);
  const free = await testServices();
  expect(free.s.harvestRadio.zones?.()).toEqual([]);
});

it('watches the club stand list version on the club channel; a free party has none', async () => {
  const { s, air } = await testServices(testClub());
  s.standList!.announce(T0);
  await tick(1000);
  expect(onAir(air, AppMessageType.StandListVersion)).toEqual([
    expect.objectContaining({ sender: s.client.myNodeNum, version: unixSeconds(T0) }),
  ]);
  const free = await testServices();
  expect(free.s.standList).toBeNull();
});

it('puts the club channels on the radio when it has others', async () => {
  const info = testClub();
  const { s, radio } = await testServices(info);
  expect(await clubChannelOf(s)).toBe('applied');
  expect(radio.channels[0]!.settings!.psk).toEqual(info.channelSet!.settings[0]!.psk);
});

it('leaves a radio alone that already has the club channels', async () => {
  const info = testClub();
  const { clients } = await connectedMesh([
    { nodeNum: 0x1234, channels: info.channelSet!.settings },
  ]);
  const s = new RadioServices(clients[0], { ...DEFAULT_SERVICES_OPTIONS, club: info });
  trackServices(s);
  expect(await clubChannelOf(s)).toBe('already');
});

it("leaving a party inside the club forgets only what its guests said; the club's board, Ask for a Hand and our check-in stay", async () => {
  const { s } = await testServices(testClub());
  await clubChannelOf(s);
  s.checkIns.checkIn({ mode: CheckInMode.Moving });
  const open = s.checkIns.current;
  const started = s.party.create();
  await tick(10_000);
  const { id } = await started;
  const heardAt = Date.now();
  // Dale is in the club (heard on its channel, or kept by an older build); Gus is a party guest
  // outside the club, heard on the party's channel.
  const dale = { node: 0x2222, mode: CheckInMode.Moving, checkInId: 5, since: heardAt };
  const gus = { ...dale, node: 0x3333, party: id };
  s.board.restore([dale, gus]);
  s.helpInbox.restore({
    open: [
      { id: 7, sender: dale.node, heardAt, party: NO_PARTY },
      { id: 8, sender: gus.node, heardAt, party: id },
    ],
    closed: [],
  });
  const left = s.party.leave();
  await tick(10_000);
  await left;
  await s.safety.flushed();
  expect(s.board.all).toEqual([dale]);
  expect(s.helpInbox.all.map((h) => h.id)).toEqual([7]);
  expect(s.checkIns.current).toEqual(open);
});

it('stays a free party without a club', async () => {
  const { s } = await testServices();
  expect(s.checkInRadio.audience).toBe('party');
  expect(s.checkInRadio.club).toBeUndefined();
  expect(s.chatRadio.segmentOfChannel(0)).toBe('party');
  expect(s.chatRadio.channelOf('party')).toBe(0);
  expect(await clubChannelOf(s)).toBe('already');
});
