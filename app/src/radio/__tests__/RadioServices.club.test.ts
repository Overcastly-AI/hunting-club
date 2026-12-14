// RadioServices in a club: club check-in places, the board's stands, whole-club chat
// and the club channels put on the radio (over the mesh FakeRadio, no Bluetooth).
import {
  CLUB_PARTY_CHANNEL,
  CORE_CONFIG,
  HOUR_MS,
  MINUTE_MS,
  MemoryPartyStore,
  NO_PARTY,
  unixSeconds,
  type Placement,
} from '@huntclub/core';
import { HOME, T0, fixedSun, onAir, party, savedParty } from '@huntclub/core/testing';
import {
  AppMessageType,
  CheckInMode,
  LOCATION_SHARE_CODES,
  generatePartyChannelSet,
  PORT,
} from '@huntclub/mesh';
import type { Polygon } from '@huntclub/shared';
import { collect, connectedMesh, seededRandom, tick } from '@huntclub/mesh/testing';

import { buildBoard } from '../../board/boardModel';
import { EMPTY_DRAFT, harvestFromDraft } from '../../harvest/form';
import { shareHarvest } from '../../harvest/HarvestRadio';
import { insertHarvest, listHarvests } from '../../harvest/harvests';
import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import { connectChat } from '../../chat/chatReceive';
import { createChatStore, groupConversation } from '../../chat/model';
import { openClubStands, withOccupancy } from '../../checkin/occupancy';
import { createMapDataStore } from '../../map/dataSource';
import { placeLabel } from '../../map/labels';
import { connectMapData, nodeDisplayName } from '../../map/meshMapData';
import { whoIs } from '../../safety/SafetyRadio';
import {
  clubChannelOf,
  disposeServices,
  testClub,
  testServices,
  trackServices,
} from '../../test-utils/radioServices';
import { RadioServices } from '../RadioServices';
import {
  DEFAULT_SERVICES_OPTIONS,
  clubLinkKey,
  type RadioClub,
  type RadioServicesOptions,
} from '../radioServicesOptions';

// Simulated time: the radio writes' pacing (200 ms each) passes instantly.
beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  disposeServices();
  jest.useRealTimers();
});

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

const DERIVED = 0x8000_0abc;
const offline = testClub({
  stands: [{ meshId: DERIVED, name: 'Field Blind', position: { lat: 40, lon: -90 } }],
});
/** A sync that changed nothing: the same club, read again into new objects. */
const reread = (info: RadioClub): RadioClub => ({ ...info, stands: [...info.stands] });

async function reloaded(checkIn: Placement, renumbered: RadioClub['renumbered']) {
  const { s, air } = await testServices(offline);
  s.checkIns.checkIn(checkIn);
  const changed = s.setClub({ club: testClub({ ...(renumbered ? { renumbered } : {}) }) });
  await tick(1000);
  return { s, changed, sent: onAir(air, AppMessageType.CheckIn) };
}
const atBlind = { mode: CheckInMode.Stand, standId: DERIVED } as const;

/** The core services and the views that carry no club data: kept, the same objects, on a reload. */
const KEPT_ON_RELOAD = [
  'checkIns',
  'board',
  'help',
  'overdue',
  'receipts',
  'delivery',
  'sharer',
  'party',
  'safetyRadio',
  'chatRadio',
  'harvestRadio',
] as const;

describe('the club reloads on the same radio link (setClub: the services live on)', () => {
  it('announces our check-in again, once, under the id the club gave the stand', async () => {
    const { s, sent } = await reloaded(atBlind, { stands: new Map([[DERIVED, 3]]) });
    expect(sent.map((m) => m.standId)).toEqual([DERIVED, 3]);
    expect(s.checkIns.current?.placement).toEqual({ mode: CheckInMode.Stand, standId: 3 });
  });

  it('keeps the check-in, sending nothing, when its id did not change', async () => {
    const { s, sent } = await reloaded(atBlind, undefined);
    expect(sent).toHaveLength(1);
    expect(s.checkIns.current?.placement).toEqual(atBlind);
    expect(s.checkIns.sharingLocation).toBe(true);
  });

  it('sends nothing when we are checked in at another place', async () => {
    const elsewhere = { mode: CheckInMode.Stand, standId: 1 } as const;
    const { s, sent } = await reloaded(elsewhere, { stands: new Map([[DERIVED, 3]]) });
    expect(sent).toHaveLength(1);
    expect(s.checkIns.current?.placement).toEqual(elsewhere);
  });
});

describe('the club reloads on the same radio link (setClub: the services live on)', () => {
  it('keeps every service, an Ask for a Hand and what the board heard; new views say so', async () => {
    const { phones } = await party({ size: 2, clubModes: true });
    const [me, other] = phones;
    const s = new RadioServices(me!.client, { ...DEFAULT_SERVICES_OPTIONS, club: offline });
    trackServices(s);
    for (const p of phones) p.receipts.stop();
    other!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 1 });
    const asked = s.help.ask();
    await tick(1000);
    expect(s.board.get(other!.client.myNodeNum)).toBeDefined();
    const before = { ...s };
    const changes: unknown[] = [];
    s.on('change', () => changes.push(true));

    const moved = testClub({
      graceMinutes: 90,
      stands: [{ meshId: 2, name: 'Ridge Ladder', position: { lat: 41, lon: -91 } }],
    });
    expect(s.setClub({ club: moved })).toBe(true);
    await tick(1000);

    // The core services and the views that don't carry club data are the same objects.
    for (const key of KEPT_ON_RELOAD) {
      expect(s[key]).toBe(before[key]);
    }
    expect(s.help.current).toMatchObject({ id: asked.id, status: 'sending' });
    expect(s.board.get(other!.client.myNodeNum)).toMatchObject({ standId: 1 });
    // The club's views are new, with its new stands and grace time.
    expect(changes).toHaveLength(1);
    expect(s.checkInRadio).not.toBe(before.checkInRadio);
    expect(s.checkInRadio).toMatchObject({ graceMinutes: 90, club: { stands: moved.stands } });
    expect(s.boardRadio).toMatchObject({ graceMinutes: 90, stands: moved.stands });
    expect(s.mapRadio.stands).toEqual(moved.stands);
    // The same club again: nothing new.
    expect(s.setClub({ club: moved })).toBe(false);
    expect(changes).toHaveLength(1);
  });
});

describe('the club reloads on the same radio link (setClub: the services live on)', () => {
  it('keeps a "Still out?" prompt waiting, and its alert, through a reload', async () => {
    jest.setSystemTime(T0);
    const { phones, air } = await party({ size: 2 });
    const s = new RadioServices(phones[0]!.client, {
      ...DEFAULT_SERVICES_OPTIONS,
      club: offline,
      sun: fixedSun(),
    });
    trackServices(s);
    for (const p of phones) p.receipts.stop();
    const prompts = collect(s.overdue, 'selfPrompt');
    const cleared = collect(s.overdue, 'selfPromptCleared');
    s.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    // fixedSun: sunset 23:00 UTC; the club's 45 minutes' grace.
    const deadline = Date.UTC(2026, 10, 26, 23, 45);
    await tick(deadline + MINUTE_MS - Date.now());
    expect(prompts).toHaveLength(1);

    s.setClub({ club: reread(offline) });
    expect(cleared).toEqual([]);
    expect(s.overdue.selfDeadline).toBe(prompts[0]!.overdueAt);
    // Unanswered: the alert still goes out when the prompt's time is up.
    await tick(prompts[0]!.alertAt - Date.now() + MINUTE_MS);
    expect(onAir(air, AppMessageType.OverdueAlert)).toHaveLength(1);
  });

  it('puts a reset club key on the radio; a reload of the same key writes nothing', async () => {
    const { clients, radios } = await connectedMesh([
      { nodeNum: 0x1234, channels: offline.channelSet!.settings },
    ]);
    const provision = jest.spyOn(clients[0], 'provision');
    const s = new RadioServices(clients[0], { ...DEFAULT_SERVICES_OPTIONS, club: offline });
    trackServices(s);
    expect(await clubChannelOf(s)).toBe('already');
    const reset = generatePartyChannelSet({ random: seededRandom(0x5e7), name: 'Club' });
    s.setClub({ club: { ...offline, channelSet: reset } });
    expect(await clubChannelOf(s)).toBe('applied');
    expect(radios[0].channels[0]!.settings!.psk).toEqual(reset.settings[0]!.psk);
    // The same key read again by the next sync: nothing to put on the radio.
    s.setClub({ club: { ...offline, channelSet: { ...reset } } });
    await clubChannelOf(s);
    expect(provision).toHaveBeenCalledTimes(1);
  });
});

describe('the club reloads on the same radio link (setClub: the services live on)', () => {
  it.each([
    ['another club', testClub({ clubId: '00000000-0000-4000-8000-0000000000b1' })],
    ['no club', undefined],
    ["the club's channels gone from this phone", testClub({ channelSet: undefined })],
  ])('leaves %s to new services (changes nothing)', async (_, next) => {
    const { s } = await testServices(offline);
    const view = s.checkInRadio;
    expect(s.setClub(next ? { club: next } : {})).toBe(false);
    expect(s.checkInRadio).toBe(view);
    expect(clubLinkKey(next)).not.toBe(clubLinkKey(offline));
  });

  it('changes nothing once disposed', async () => {
    const { s } = await testServices(offline);
    s.dispose();
    expect(s.setClub({ club: reread(offline) })).toBe(false);
  });
});

const RIDGE = { lat: 40.01, lon: -90 };
// The club's channels are already on both radios (none to put on): the two phones hear each other.
const ours = testClub({
  channelSet: undefined,
  stands: [
    { meshId: 1, name: 'Creek Stand', position: { lat: 40, lon: -90 } },
    { meshId: 2, name: 'Ridge Ladder', position: RIDGE },
  ],
});

async function heardCheckIn() {
  const { phones, air } = await party({ size: 2, clubModes: true });
  const [me, other] = phones;
  const s = new RadioServices(me!.client, { ...DEFAULT_SERVICES_OPTIONS, club: ours });
  trackServices(s);
  for (const p of phones) p.receipts.stop();
  const chat = createChatStore();
  const stopChat = connectChat(s.chatRadio, chat);
  const dale = other!.client.myNodeNum;
  const daleName = nodeDisplayName(me!.client.nodes.get(dale), dale);
  other!.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 2, pin: RIDGE });
  await tick(1000);
  stopChat();
  return { s, air, other: other!, dale, daleName, chat };
}

describe("club names and who is in which stand, on every mesh view (another member's check-in)", () => {
  it("names the stand on the map, the board, chat cards and safety alerts, not 'Club stand'", async () => {
    const { s, dale, daleName, chat } = await heardCheckIn();
    const map = createMapDataStore();
    const stop = connectMapData(s.mapRadio, map, s.names);
    expect(map.getSnapshot().hunters.map((h) => placeLabel(h.place))).toEqual(['Ridge Ladder']);
    stop();
    const { boardRadio: b } = s;
    const board = buildBoard(
      {
        myNodeNum: b.client.myNodeNum,
        nodes: b.client.nodes,
        checkIns: b.board.all,
        stands: b.stands,
        graceMinutes: b.graceMinutes,
        ...(b.names ? { names: b.names } : {}),
        sun: fixedSun(),
      },
      Date.now(),
    );
    expect(board.out.map((o) => o.place)).toEqual(['Ridge Ladder']);
    expect(whoIs(s.safetyRadio, dale).place).toEqual({ kind: 'stand', name: 'Ridge Ladder' });
    // The card is in the Whole club thread: it came on the club's channel.
    expect(chat.getSnapshot()).toEqual([
      expect.objectContaining({
        kind: 'system',
        conversation: groupConversation('club'),
        fromName: daleName,
        text: expect.stringContaining('Ridge Ladder'),
      }),
    ]);
  });

  it('marks the stand taken for Check In and the nearest stand, from the same rule as the map', async () => {
    const { s, daleName } = await heardCheckIn();
    const { club: view } = s.checkInRadio;
    const stands = withOccupancy(view!.stands, view!.board.all, view!.nameOf);
    expect(stands.map((st) => [st.name, st.occupiedBy])).toEqual([
      ['Creek Stand', undefined],
      ['Ridge Ladder', daleName],
    ]);
    expect(openClubStands(view!.stands, s.board.all).map((st) => st.name)).toEqual(['Creek Stand']);
  });
});

describe("club names and who is in which stand, on every mesh view (another member's check-in)", () => {
  it('follows a renamed stand at once, and never sends our check-in again for it', async () => {
    const { s, air, other, dale } = await heardCheckIn();
    s.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 1 });
    const view = s.checkInRadio;
    const renamed = { ...ours, stands: ours.stands.map((st) => ({ ...st, name: `${st.name} 2` })) };
    expect(s.setClub({ club: renamed })).toBe(true);
    expect(whoIs(s.safetyRadio, dale).place).toEqual({ kind: 'stand', name: 'Ridge Ladder 2' });
    expect(s.names.stand?.(1)).toBe('Creek Stand 2');
    // Others checking in and out change who is in the stands, never the view or our check-in.
    expect(s.checkInRadio).not.toBe(view);
    const again = s.checkInRadio;
    other.checkIns.checkOut();
    await tick(1000);
    expect(s.board.get(dale)).toBeUndefined();
    expect(s.checkInRadio).toBe(again);
    const ourCheckIns = onAir(air, AppMessageType.CheckIn).filter(
      (m) => m.sender === s.client.myNodeNum,
    );
    expect(ourCheckIns).toHaveLength(1);
  });

  it('counts who should get a group message: radios heard on the channel, the party by its roster', async () => {
    const { s } = await heardCheckIn();
    // Only the other member was heard on the club's channel; no party, so nobody on its slot.
    expect(s.chatRadio.groupSize('club')).toBe(1);
    expect(s.chatRadio.groupSize('party')).toBe(0);
  });
});

/** A square around `c`, `d` degrees each way. */
const square = (c: { lat: number; lon: number }, d: number): Polygon => ({
  type: 'Polygon',
  coordinates: [
    [
      [c.lon - d, c.lat - d],
      [c.lon + d, c.lat - d],
      [c.lon + d, c.lat + d],
      [c.lon - d, c.lat + d],
      [c.lon - d, c.lat - d],
    ],
  ],
});
const EAST = { lat: HOME.lat, lon: HOME.lon + 0.02 };
const zoneClub = (over: Partial<RadioClub> = {}) =>
  testClub({
    locationPolicy: 'zone',
    properties: [{ meshId: 2, name: 'North Farm', boundary: square(HOME, 0.05) }],
    zones: [
      { meshId: 7, name: 'Creek Bottom', boundary: square(HOME, 0.005) },
      { meshId: 8, name: 'Ridge', boundary: square(EAST, 0.005) },
    ],
    ...over,
  });
let here: { lat: number; lon: number } = { ...HOME };
const phoneFix = async () => ({ ...here, time: Date.now() });
/** Walks to the Ridge and stays until the phone has said so. */
async function walkToRidge(s: RadioServices) {
  here = { ...EAST };
  await tick(CORE_CONFIG.zonePresence.dwellMs + 3 * CORE_CONFIG.zonePresence.fixEveryMs);
  expect(s.checkIns.current?.where).toEqual({ propertyId: 2, zoneId: 8 });
}

/** The hooks every 'Zone only (Location privacy)' group runs. */
function zoneOnlyHooks() {
  beforeEach(() => {
    here = { ...HOME };
  });
}

describe('Zone only (Location privacy)', () => {
  zoneOnlyHooks();

  it('a check-in says the property and zone from where we are, never the point', async () => {
    const { s, air } = await testServices(zoneClub(), { phoneFix });
    await clubChannelOf(s);
    s.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME, name: 'Big oak' });
    await tick(5_000);
    const [sent] = onAir(air, AppMessageType.CheckIn);
    expect(sent).toMatchObject({
      mode: CheckInMode.Spot,
      propertyId: 2,
      zoneId: 7,
      share: LOCATION_SHARE_CODES.zone,
    });
    expect(sent).not.toHaveProperty('pin');
    expect(sent).not.toHaveProperty('name');
    expect(s.checkIns.sharingLocation).toBe(false);
    await tick(10 * MINUTE_MS);
    expect(air.log.filter((p) => Number(p.data.portnum) === PORT.position)).toEqual([]);
  });

  it('on the move, the phone says a new zone once it has held for the dwell', async () => {
    const { s, air } = await testServices(zoneClub(), { phoneFix });
    await clubChannelOf(s);
    s.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(5_000);
    await walkToRidge(s);
    expect(onAir(air, AppMessageType.ZonePresence)).toEqual([
      expect.objectContaining({ propertyId: 2, zoneId: 8 }),
    ]);
  });
});

/** The harvest logged in these cases. */
const draft = { ...EMPTY_DRAFT, species: 'Deer', sex: 'male' as const };
/** Logs a harvest from the open check-in, as the Log a harvest sheet saves it. */
async function logHarvest(s: RadioServices, keepWhere = true) {
  const db = await createMigratedTestDatabase();
  const now = Date.now();
  const sharer = keepWhere ? s.harvestRadio.sharer : undefined;
  await insertHarvest(db, harvestFromDraft(draft, s.checkIns.current, now, sharer), now);
  return db;
}
/** Shares it from My harvests (nobody else is on the club channel here: we read the air). */
async function shareFromMyHarvests(s: RadioServices, db: Awaited<ReturnType<typeof logHarvest>>) {
  const [harvest] = await listHarvests(db);
  void shareHarvest(s.harvestRadio, db, harvest!, 'club');
  await tick(5_000);
}

describe('Zone only (Location privacy)', () => {
  zoneOnlyHooks();

  describe('a harvest shared later from My harvests (its zone is kept when logged)', () => {
    it('logged on the move in Creek Bottom, shared from the Ridge: sends Creek Bottom', async () => {
      const { s, air } = await testServices(zoneClub(), { phoneFix });
      await clubChannelOf(s);
      s.checkIns.checkIn({ mode: CheckInMode.Moving });
      await tick(2 * CORE_CONFIG.zonePresence.fixEveryMs);
      const db = await logHarvest(s);
      expect((await listHarvests(db))[0]?.where).toEqual({ propertyId: 2, zoneId: 7 });

      await walkToRidge(s);
      await shareFromMyHarvests(s, db);
      const [sent] = onAir(air, AppMessageType.HarvestShare);
      expect(sent).toMatchObject({
        mode: CheckInMode.Moving,
        propertyId: 2,
        zoneId: 7,
        share: LOCATION_SHARE_CODES.zone,
      });
      expect(sent).not.toHaveProperty('pin');
    });

    it('logged on the move before the phone has a fix: nothing kept, never "off every property"', async () => {
      const { s } = await testServices(zoneClub());
      await clubChannelOf(s);
      s.checkIns.checkIn({ mode: CheckInMode.Moving });
      const db = await logHarvest(s);
      expect((await listHarvests(db))[0]).not.toHaveProperty('where');
    });
  });
});

describe('Zone only (Location privacy)', () => {
  zoneOnlyHooks();

  describe('a harvest shared later from My harvests (its zone is kept when logged)', () => {
    it('logged at a stand: the stand’s zone, not where the phone is', async () => {
      const ridgeStand = { meshId: 5, name: 'Ridge Stand', position: EAST };
      const { s } = await testServices(zoneClub({ stands: [ridgeStand] }), { phoneFix });
      await clubChannelOf(s);
      s.checkIns.checkIn({ mode: CheckInMode.Stand, standId: 5 });
      await tick(5_000);
      const db = await logHarvest(s);
      expect((await listHarvests(db))[0]?.where).toEqual({ propertyId: 2, zoneId: 8 });
    });

    it('a harvest logged before its zone was kept (migration 28) falls back to the zone now', async () => {
      const { s, air } = await testServices(zoneClub(), { phoneFix });
      await clubChannelOf(s);
      s.checkIns.checkIn({ mode: CheckInMode.Moving });
      await tick(2 * CORE_CONFIG.zonePresence.fixEveryMs);
      const db = await logHarvest(s, false);
      expect((await listHarvests(db))[0]).not.toHaveProperty('where');

      await walkToRidge(s);
      await shareFromMyHarvests(s, db);
      expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({
        propertyId: 2,
        zoneId: 8,
      });
    });

    it('under Exact nothing changes: the pin, no zone and no share field', async () => {
      const { s, air } = await testServices(zoneClub({ locationPolicy: 'exact' }), { phoneFix });
      await clubChannelOf(s);
      s.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME, name: 'Big oak' });
      await tick(5_000);
      const db = await logHarvest(s);
      here = { ...EAST };
      await shareFromMyHarvests(s, db);
      const [sent] = onAir(air, AppMessageType.HarvestShare);
      expect(sent).toMatchObject({ mode: CheckInMode.Spot, pin: { lat: HOME.lat, lon: HOME.lon } });
      for (const field of ['share', 'propertyId', 'zoneId']) expect(sent).not.toHaveProperty(field);
    });
  });
});

describe('Zone only (Location privacy)', () => {
  zoneOnlyHooks();

  it('Ask for a Hand goes at once with the freshest pin we have and its age; later copies carry a fresh fix', async () => {
    const { s, radio, client, air } = await testServices(zoneClub(), { phoneFix });
    await clubChannelOf(s);
    // The radio's own record says HOME (an earlier outing that shared exact)...
    radio.gps = { ...HOME };
    radio.channels[0]!.settings!.moduleSettings!.positionPrecision = 32;
    expect(radio.broadcastOwnPosition()).toBe(true);
    radio.channels[0]!.settings!.moduleSettings!.positionPrecision = 0;
    radio.gps = undefined;
    await tick(1_000);
    expect(client.nodes.get(client.myNodeNum)?.position).toBeDefined();
    // ...and the hunter walked to the Ridge since, under Zone only (precision 0: no update).
    here = { ...EAST };
    await tick(10 * MINUTE_MS);
    s.help.ask();
    // No wait: the first copy is on the air at once, with the old pin and how old it is.
    await tick(1_000);
    const [first] = onAir(air, AppMessageType.HelpRequest);
    expect(first?.pin?.lat).toBeCloseTo(HOME.lat, 5);
    expect(first?.pin?.lon).toBeCloseTo(HOME.lon, 5);
    expect(first?.pinAge).toBeGreaterThanOrEqual(10 * 60);
    // The next copy carries the phone's fresh fix.
    await tick(CORE_CONFIG.help.initialMs * 1.5);
    const later = onAir(air, AppMessageType.HelpRequest)[1];
    expect(later?.id).toBe(first?.id);
    expect(later?.pin?.lat).toBeCloseTo(EAST.lat, 5);
    expect(later?.pin?.lon).toBeCloseTo(EAST.lon, 5);
    expect(later?.pinAge ?? 0).toBeLessThan(60);
  });
});

describe('Zone only (Location privacy)', () => {
  zoneOnlyHooks();

  it('Ask for a Hand from a radio with no fix: seen at once, then one more copy with the phone’s fix', async () => {
    const { phones, air } = await party({ size: 2, radio: { gpsPresent: false } });
    const s = new RadioServices(phones[0]!.client, { ...DEFAULT_SERVICES_OPTIONS, phoneFix });
    trackServices(s);
    here = { ...EAST };
    const { id } = s.help.ask();
    await tick(5_000);
    // Never waited for a fix: the first copy went with none, and Bob saw it.
    const [first, late] = onAir(air, AppMessageType.HelpRequest);
    expect(first).not.toHaveProperty('pin');
    expect(s.help.current?.status).toBe('acknowledged');
    // The phone found where we are: the same request once more, carrying it.
    expect(late).toMatchObject({ id });
    expect(late?.pin?.lat).toBeCloseTo(EAST.lat, 5);
    expect(late?.pin?.lon).toBeCloseTo(EAST.lon, 5);
    expect(late?.pinAge ?? 0).toBeLessThan(60);
    await tick(HOUR_MS);
    expect(onAir(air, AppMessageType.HelpRequest)).toHaveLength(2);
  });

  it('the club changing its policy reaches the check-in in place (setClub)', async () => {
    const exact = zoneClub({ locationPolicy: 'exact' });
    const { s } = await testServices(exact, { phoneFix });
    s.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    expect(s.checkIns.share).toBe('exact');
    s.setClub({ club: { ...exact, locationPolicy: 'zone' } });
    expect(s.checkIns.share).toBe('zone');
    s.setClub({ club: { ...exact, locationPolicy: 'zone', showExact: true } });
    expect(s.checkIns.share).toBe('exact');
    expect(s.privacy.current).toMatchObject({ policy: 'zone', showExact: true });
  });
});
