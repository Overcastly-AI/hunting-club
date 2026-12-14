// Two club members, each phone paired to its own stock radio, end to end (the owner's TestFlight
// report): the radios start as a member might bring them (stock LongFast channel, a role that
// hides them, no NodeInfo broadcasts, no GPS, no clock). After the app applies the club radio
// profile they must find each other, DM, chat (from the app and from the radio's own screen),
// and see each other's position while checked in, and none after check-out.
import {
  CheckInMode,
  HUNT_POSITION_PRECISION,
  HUNT_NODE_INFO_BROADCAST_SECS,
  Protobufs,
  type PhonePosition,
} from '@huntclub/mesh';
import {
  STOCK_DEFAULT_CHANNEL,
  STOCK_POSITION_CONFIG,
  collect,
  tick,
  type FakeAir,
} from '@huntclub/mesh/testing';
import { LocationShare, LOCATION_SHARE_INTERVAL_MS } from '../locationShare';
import { PartyService } from '../partyService';
import { MemoryPartyStore } from '../partyStore';
import { HOME, T0, party, settle } from '../testing/party';
import { CLUB, positionsFrom } from '../testing/clubFixtures';

const { Channel, Config } = Protobufs;

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

async function clubMembers() {
  const { phones, air } = await party({
    size: 2,
    clubModes: true,
    air: { introduce: false },
    radio: {
      channels: [STOCK_DEFAULT_CHANNEL],
      device: {
        role: Config.Config_DeviceConfig_Role.CLIENT_HIDDEN,
        rebroadcastMode: Config.Config_DeviceConfig_RebroadcastMode.LOCAL_ONLY,
        nodeInfoBroadcastSecs: 0,
      },
      position: STOCK_POSITION_CONFIG,
      gpsPresent: false,
      validTime: false,
    },
  });
  return {
    air,
    phones: phones.map((p, i) => {
      const fix: PhonePosition = { lat: HOME.lat + i * 0.01, lon: HOME.lon, time: T0 };
      const partyService = new PartyService(p.ctx, {
        store: new MemoryPartyStore(),
        clubChannelSet: CLUB,
        sharingLocation: () => p.checkIns.sharingLocation,
      });
      const share = new LocationShare(p.ctx, {
        checkIns: p.checkIns,
        applyProfile: (opts) => partyService.applyProfile(opts),
        profileWrite: (opts) => partyService.profileWrite(opts),
        phoneFix: async () => ({ ...fix, time: Date.now() }),
      }).start();
      return { ...p, fix, party: partyService, share };
    }),
  };
}

type ClubParty = Awaited<ReturnType<typeof clubMembers>>;
type ClubMember = ClubParty['phones'][number];

/** The club radio profile, at connect. */
async function applyClubProfile(phones: ClubMember[], a: ClubMember, b: ClubMember) {
  for (const p of phones) await settle(p.party.applyProfile());
  for (const p of phones) {
    expect(p.radio.violations).toEqual([]);
    expect(p.radio.reboots).toBe(1);
    expect(p.radio.device).toMatchObject({
      role: Config.Config_DeviceConfig_Role.CLIENT,
      rebroadcastMode: Config.Config_DeviceConfig_RebroadcastMode.ALL,
      nodeInfoBroadcastSecs: HUNT_NODE_INFO_BROADCAST_SECS,
    });
    expect(p.radio.channels[0]).toMatchObject({ role: Channel.Channel_Role.PRIMARY });
    expect(p.radio.channels[0]!.settings).toMatchObject({
      name: 'Club',
      psk: CLUB.settings[0]!.psk,
    });
    // Checked out: no position sharing on any channel.
    expect(
      p.radio.channels.map((c) => c?.settings?.moduleSettings?.positionPrecision ?? 0),
    ).toEqual(Array(8).fill(0));
    expect(p.radio.lora).toMatchObject({ txEnabled: true, hopLimit: 3 });
    expect(p.radio.canTransmit).toBe(true);
    expect(p.party.radioMatchesProfile()).toBe(true);
  }
  expect(a.radio.airSlot).toBe(b.radio.airSlot);
  // Applying again writes nothing and reboots nothing (at every connect).
  await settle(a.party.applyProfile());
  expect(a.radio.reboots).toBe(1);
}

/** Discovery: NodeInfo over the air (the radios knew nothing of each other). */
async function discover(a: ClubMember, b: ClubMember) {
  expect(a.client.nodes.get(b.client.myNodeNum)?.user).toBeUndefined();
  a.client.sendNodeInfo({ wantResponse: true });
  await tick(2_000);
  expect(a.client.nodes.get(b.client.myNodeNum)?.user?.publicKey).toHaveLength(32);
  expect(b.client.nodes.get(a.client.myNodeNum)?.user?.publicKey).toHaveLength(32);
  // No radio clock: the phone dates what it heard.
  const heard = b.client.nodes.get(a.client.myNodeNum)?.lastHeard ?? 0;
  expect(Date.now() / 1000 - heard).toBeLessThan(3);
}

/** DM and club chat, from the app and from the radio's own screen. */
async function dmAndChat(a: ClubMember, b: ClubMember) {
  const atB = collect(b.client, 'text');
  const dm = a.client.sendText('Meet at the truck', { to: b.client.myNodeNum, wantAck: true });
  await tick(3_000);
  await expect(dm.result).resolves.toMatchObject({ status: 'acked', by: b.client.myNodeNum });
  a.client.sendText('Club: heading in', { channel: 0 });
  await tick(3_000);
  a.radio.sendFromDevice('typed on the radio');
  await tick(500);
  expect(atB.map((t) => [t.text, t.isDirect])).toEqual([
    ['Meet at the truck', true],
    ['Club: heading in', false],
    ['typed on the radio', false],
  ]);
}

/** Check-in: A's position reaches B (radio without GPS: the phone's fix). */
async function checkInShares(air: FakeAir, a: ClubMember, b: ClubMember) {
  const writesBefore = a.radio.adminLog.length;
  a.checkIns.checkIn({ mode: CheckInMode.Moving });
  await tick(2_000);
  expect(b.board.get(a.client.myNodeNum)).toMatchObject({ mode: CheckInMode.Moving });
  // Sharing on: one set_channel (precision on the club channel), no reboot.
  expect(a.radio.adminLog.slice(writesBefore).map((m) => m.payloadVariant.case)).toEqual([
    'setChannel',
  ]);
  expect(a.radio.reboots).toBe(1);
  expect(a.radio.channels[0]!.settings!.moduleSettings!.positionPrecision).toBe(
    HUNT_POSITION_PRECISION,
  );
  const seen = b.client.nodes.get(a.client.myNodeNum)!;
  expect(seen.position!.latitudeI).toBe(Math.round(a.fix.lat * 1e7));
  // Dated by B's phone when it heard it (A's radio has no clock).
  expect(Date.now() - seen.positionAt!).toBeLessThanOrEqual(2_000);
  // The radio took the phone's fix as its own and shares it on its schedule too.
  expect(a.radio.broadcastOwnPosition()).toBe(true);
  // And the phone's fix goes out again each interval while checked in.
  const sent = positionsFrom(air, a.client.myNodeNum);
  await tick(LOCATION_SHARE_INTERVAL_MS);
  expect(positionsFrom(air, a.client.myNodeNum)).toBe(sent + 1);
  // B (not checked in) shares nothing.
  expect(positionsFrom(air, b.client.myNodeNum)).toBe(0);
  expect(b.radio.broadcastOwnPosition()).toBe(false);
}

/** Check-out: nothing more. */
async function checkOutStops(air: FakeAir, phones: ClubMember[], a: ClubMember, b: ClubMember) {
  a.checkIns.checkOut();
  await tick(2_000);
  expect(b.board.get(a.client.myNodeNum)).toBeUndefined();
  expect(a.radio.channels[0]!.settings!.moduleSettings!.positionPrecision).toBe(0);
  expect(a.radio.broadcastOwnPosition()).toBe(false);
  const after = positionsFrom(air, a.client.myNodeNum);
  await tick(3 * LOCATION_SHARE_INTERVAL_MS);
  expect(positionsFrom(air, a.client.myNodeNum)).toBe(after);
  expect(a.radio.reboots).toBe(1);
  for (const p of phones) expect(p.radio.violations).toEqual([]);
}

it('two club radios: profile, discovery, DM, chat and positions only while checked in', async () => {
  const { air, phones } = await clubMembers();
  const [a, b] = phones as [ClubMember, ClubMember];

  await applyClubProfile(phones, a, b);
  await discover(a, b);
  await dmAndChat(a, b);
  await checkInShares(air, a, b);
  await checkOutStops(air, phones, a, b);
});
