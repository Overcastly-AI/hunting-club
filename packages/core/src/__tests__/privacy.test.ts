// Location privacy (Milestone 17, docs/SPEC.md "Location privacy"): two club members over FakeAir,
// each phone with its own LocationPrivacy. Alice hunts; Bob's phone is what the club sees.
import {
  AppMessageType,
  CheckInMode,
  HUNT_POSITION_PRECISION,
  LOCATION_SHARE_CODES,
  Protobufs,
  base64UrlEncode,
  clubChannelSet,
  type PhonePosition,
  PORT,
} from '@huntclub/mesh';
import { collect, tick } from '@huntclub/mesh/testing';
import { POLICY_WIDENED_NOTICE } from '@huntclub/shared';
import type { Placement, ZoneWhere } from '../placement';
import { positionShown } from '../memberCheckIn';
import type { CheckInOptions } from '../openCheckIn';
import { CORE_CONFIG, MINUTE_MS, SECOND_MS } from '../config';
import { HarvestSharer, type HarvestToShare } from '../harvest';
import { HelpRequester } from '../help';
import { LocationShare, LOCATION_SHARE_INTERVAL_MS } from '../locationShare';
import { OverdueMonitor } from '../overdue';
import { PartyService } from '../partyService';
import { MemoryPartyStore } from '../partyStore';
import { LocationPrivacy } from '../privacy';
import { StandListWatch } from '../standList';
import { ZonePresenceSender } from '../zonePresence';
import { HOME, T0, fixedSun, onAir, party } from '../testing/party';

beforeEach(() => jest.useFakeTimers({ now: T0 }));
afterEach(() => jest.useRealTimers());

const CLUB = clubChannelSet(base64UrlEncode(new Uint8Array(32).fill(0x2a)));
/** Mesh ids of the test club's ground. */
const NORTH_FARM = 2;
const CREEK_BOTTOM = 7;
const RIDGE = 8;
const CREEK_STAND = 41;

/** Where each placement is (the app does this with placeAt): a fixed answer for these tests. */
const zoneOf = (p: Placement): ZoneWhere =>
  p.mode === CheckInMode.Zone
    ? { propertyId: NORTH_FARM, zoneId: p.zoneId }
    : { propertyId: NORTH_FARM, zoneId: CREEK_BOTTOM };

async function settle<T>(p: Promise<T>, ms = 30_000): Promise<T> {
  let done = false;
  const out = p.finally(() => (done = true));
  out.catch(() => {});
  for (let t = 0; t < ms && !done; t += 500) await tick(500);
  return out;
}

/** Alice and Bob in a Zone only club, radios on the club profile, Alice's phone with a fix. */
async function club(opts: { policy?: 'exact' | 'zone'; checkIn?: Partial<CheckInOptions> } = {}) {
  const privacy = [0, 1].map(() => new LocationPrivacy({ policy: opts.policy ?? 'zone' }));
  const { phones, air } = await party({
    size: 2,
    clubModes: true,
    checkIn: (i) => ({ privacy: privacy[i]!, zoneOf, ...opts.checkIn }),
    radio: { gpsPresent: false },
  });
  const fix: PhonePosition = { lat: HOME.lat, lon: HOME.lon, time: T0 };
  const out = phones.map((p, i) => {
    const partyService = new PartyService(p.ctx, {
      store: new MemoryPartyStore(),
      clubChannelSet: CLUB,
      sharingLocation: () => p.checkIns.sharingLocation,
    });
    const share = new LocationShare(p.ctx, {
      checkIns: p.checkIns,
      applyProfile: () => partyService.applyProfile(),
      profileWrite: () => partyService.profileWrite(),
      phoneFix: async () => ({ ...fix, time: Date.now() }),
    }).start();
    return { ...p, privacy: privacy[i]!, party: partyService, share };
  });
  for (const p of out) await settle(p.party.applyProfile());
  const [alice, bob] = out as [(typeof out)[0], (typeof out)[0]];
  return { alice, bob, air };
}

type Air = Awaited<ReturnType<typeof club>>['air'];
const positionsFrom = (air: Air, node: number) =>
  air.log.filter((p) => p.from === node && Number(p.data.portnum) === PORT.position).length;
const precisions = (radio: { channels: readonly (Protobufs.Channel.Channel | undefined)[] }) =>
  radio.channels.map((c) => c?.settings?.moduleSettings?.positionPrecision ?? 0);

describe('zone-only CheckIn', () => {
  it.each<[string, Placement]>([
    ['at a stand', { mode: CheckInMode.Stand, standId: CREEK_STAND, pin: HOME }],
    ['at a spot', { mode: CheckInMode.Spot, pin: HOME, name: 'Big oak' }],
    ['in a zone', { mode: CheckInMode.Zone, zoneId: RIDGE, pin: HOME }],
    ['on the move', { mode: CheckInMode.Moving, pin: HOME }],
  ])('%s never carries a pin or a stand id: only mode, property, zone and share', async (_n, p) => {
    const { alice, air } = await club();
    alice.checkIns.checkIn(p);
    await tick(1_000);
    const [sent] = onAir(air, AppMessageType.CheckIn);
    expect(sent).not.toHaveProperty('pin');
    expect(sent).not.toHaveProperty('standId');
    expect(sent).toMatchObject({
      mode: p.mode,
      propertyId: NORTH_FARM,
      zoneId: p.mode === CheckInMode.Zone ? RIDGE : CREEK_BOTTOM,
      share: LOCATION_SHARE_CODES.zone,
    });
    expect(alice.checkIns.share).toBe('zone');
    expect(alice.checkIns.current?.where).toEqual({
      propertyId: NORTH_FARM,
      zoneId: p.mode === CheckInMode.Zone ? RIDGE : CREEK_BOTTOM,
    });
  });

  it('off every property: neither id, still share = zone', async () => {
    const { alice, air } = await club({ checkIn: { zoneOf: () => ({}) } });
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(1_000);
    const [sent] = onAir(air, AppMessageType.CheckIn);
    expect(sent).toEqual(
      expect.not.objectContaining({ propertyId: expect.anything(), zoneId: expect.anything() }),
    );
    expect(sent!.share).toBe(LOCATION_SHARE_CODES.zone);
  });

  it('under Exact it is as before, plus share = exact; nobody can choose zone only', async () => {
    const { alice, air } = await club({ policy: 'exact' });
    alice.privacy.setShowExact(false);
    alice.checkIns.checkIn({ mode: CheckInMode.Stand, standId: CREEK_STAND, pin: HOME });
    await tick(1_000);
    expect(onAir(air, AppMessageType.CheckIn)[0]).toMatchObject({
      standId: CREEK_STAND,
      pin: { lat: HOME.lat, lon: HOME.lon },
      share: LOCATION_SHARE_CODES.exact,
    });
    expect(alice.checkIns.sharingLocation).toBe(true);
  });
});

describe('zone-only CheckIn on the move with no fix (the phone cannot tell where it is)', () => {
  const noFixOnTheMove = (p: Placement) => (p.mode === CheckInMode.Moving ? undefined : zoneOf(p));

  it('keeps the zone the last check-in said: a stand to On the move, the party still sees it', async () => {
    const { alice, air } = await club({ checkIn: { zoneOf: noFixOnTheMove } });
    alice.checkIns.checkIn({ mode: CheckInMode.Stand, standId: CREEK_STAND });
    await tick(1_000);
    alice.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(1_000);
    const [, moved] = onAir(air, AppMessageType.CheckIn);
    expect(moved).toMatchObject({
      mode: CheckInMode.Moving,
      propertyId: NORTH_FARM,
      zoneId: CREEK_BOTTOM,
    });
    expect(alice.checkIns.current?.where).toEqual({
      propertyId: NORTH_FARM,
      zoneId: CREEK_BOTTOM,
    });
  });

  it('first check-in: where is unknown, not off every property', async () => {
    const { alice } = await club({ checkIn: { zoneOf: noFixOnTheMove } });
    alice.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(1_000);
    expect(alice.checkIns.share).toBe('zone');
    expect(alice.checkIns.current?.where).toBeUndefined();
  });
});

describe('positions under Zone only', () => {
  it('the radio has precision 0 on every channel and the phone never sends POSITION_APP', async () => {
    const { alice, bob, air } = await club();
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(2_000);
    expect(alice.checkIns.sharingLocation).toBe(false);
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    expect(alice.radio.broadcastOwnPosition()).toBe(false);
    await tick(3 * LOCATION_SHARE_INTERVAL_MS);
    expect(positionsFrom(air, alice.client.myNodeNum)).toBe(0);
    expect(bob.client.nodes.get(alice.client.myNodeNum)?.position).toBeUndefined();
  });

  it('Show my exact location: 32 on the hunt channel, a lone set_channel with no reboot', async () => {
    const { alice, air } = await club();
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(2_000);
    const reboots = alice.radio.reboots;
    const writes = alice.radio.adminLog.length;
    const checkIns = collect(alice.checkIns, 'change');

    alice.privacy.setShowExact(true);
    await tick(2_000);
    expect(alice.radio.adminLog.slice(writes).map((m) => m.payloadVariant.case)).toEqual([
      'setChannel',
    ]);
    expect(alice.radio.reboots).toBe(reboots);
    expect(precisions(alice.radio)).toEqual([HUNT_POSITION_PRECISION, ...Array(7).fill(0)]);
    // A fresh CheckIn says what we share now.
    expect(checkIns.at(-1)?.share).toBe('exact');
    expect(onAir(air, AppMessageType.CheckIn).at(-1)).toMatchObject({
      share: LOCATION_SHARE_CODES.exact,
      pin: { lat: HOME.lat, lon: HOME.lon },
    });
    expect(positionsFrom(air, alice.client.myNodeNum)).toBeGreaterThan(0);

    // Off again: back to 0, another lone set_channel.
    const back = alice.radio.adminLog.length;
    alice.privacy.setShowExact(false);
    await tick(2_000);
    expect(alice.radio.adminLog.slice(back).map((m) => m.payloadVariant.case)).toEqual([
      'setChannel',
    ]);
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    expect(alice.radio.reboots).toBe(reboots);
    expect(onAir(air, AppMessageType.CheckIn).at(-1)).not.toHaveProperty('pin');
  });

  it('an open Ask for a Hand shares exact (32, a lone set_channel) until it ends', async () => {
    const { alice, bob, air } = await club();
    const help = new HelpRequester(alice.ctx, {
      getLocation: () => HOME,
      checkIns: alice.checkIns,
      schedule: { initialMs: 60 * MINUTE_MS },
    });
    alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(2_000);
    const reboots = alice.radio.reboots;
    const writes = alice.radio.adminLog.length;
    const checkInsBefore = onAir(air, AppMessageType.CheckIn).length;

    help.ask('Turned an ankle');
    await tick(2_000);
    expect(alice.privacy.helpOpen).toBe(true);
    expect(alice.checkIns.sharingLocation).toBe(true);
    expect(alice.radio.adminLog.slice(writes).map((m) => m.payloadVariant.case)).toEqual([
      'setChannel',
    ]);
    expect(alice.radio.reboots).toBe(reboots);
    expect(precisions(alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);
    // The request carries the exact pin, and the zone beside it; the check-in still says zone.
    expect(onAir(air, AppMessageType.HelpRequest)[0]).toMatchObject({
      pin: { lat: HOME.lat, lon: HOME.lon },
      zoneId: CREEK_BOTTOM,
      propertyId: NORTH_FARM,
    });
    expect(onAir(air, AppMessageType.CheckIn)).toHaveLength(checkInsBefore);
    expect(positionsFrom(air, alice.client.myNodeNum)).toBeGreaterThan(0);
    // Bob draws her dot while the request is open, never after.
    const heard = bob.client.nodes.get(alice.client.myNodeNum)!;
    const entry = bob.board.get(alice.client.myNodeNum)!;
    expect(positionShown(entry, heard.positionAt!, true)).toBe(true);
    expect(positionShown(entry, heard.positionAt!, false)).toBe(false);

    help.cancel();
    await tick(2_000);
    expect(alice.privacy.helpOpen).toBe(false);
    expect(alice.checkIns.sharingLocation).toBe(false);
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    expect(alice.radio.reboots).toBe(reboots);
    help.dispose();
  });
});

describe('an Ask for a Hand while not checked in', () => {
  it('shares position (32 and the phone fix) until it ends, not just its first pin', async () => {
    const { alice, air } = await club({ policy: 'exact' });
    const help = new HelpRequester(alice.ctx, {
      getLocation: () => HOME,
      checkIns: alice.checkIns,
      schedule: { initialMs: 60 * MINUTE_MS },
    });
    expect(alice.checkIns.current).toBeNull();
    help.ask('Turned an ankle');
    await tick(2_000);
    expect(alice.checkIns.sharingLocation).toBe(true);
    expect(precisions(alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);
    const first = positionsFrom(air, alice.client.myNodeNum);
    await tick(2 * LOCATION_SHARE_INTERVAL_MS);
    expect(positionsFrom(air, alice.client.myNodeNum)).toBeGreaterThan(first);

    help.cancel();
    await tick(2_000);
    expect(alice.checkIns.sharingLocation).toBe(false);
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    const ended = positionsFrom(air, alice.client.myNodeNum);
    await tick(2 * LOCATION_SHARE_INTERVAL_MS);
    expect(positionsFrom(air, alice.client.myNodeNum)).toBe(ended);
    help.dispose();
  });
});

describe('ending an Ask for a Hand, and the radio following what is wanted', () => {
  const ZEROS = Array(8).fill(0);
  /** Alice checked in at a spot under Zone only, her Ask for a Hand not asked yet. */
  async function checkedIn() {
    const c = await club();
    const help = new HelpRequester(c.alice.ctx, {
      getLocation: () => HOME,
      checkIns: c.alice.checkIns,
      schedule: { initialMs: 60 * MINUTE_MS },
    });
    c.alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(2_000);
    return { ...c, help };
  }
  /** The same, with her Ask for a Hand open (32 on the radio). */
  async function helpOpen() {
    const c = await checkedIn();
    const request = c.help.ask('Turned an ankle');
    await tick(2_000);
    expect(precisions(c.alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);
    return { ...c, request };
  }
  const setChannels = (radio: { adminLog: readonly Protobufs.Admin.AdminMessage[] }, from = 0) =>
    radio.adminLog.slice(from).filter((m) => m.payloadVariant.case === 'setChannel');
  const transactions = (radio: { adminLog: readonly Protobufs.Admin.AdminMessage[] }, from = 0) =>
    radio.adminLog.slice(from).filter((m) => m.payloadVariant.case === 'beginEditSettings');

  it('checking out ends it as "I\'m OK" does: one HelpEnded, and the next check-in is zone only', async () => {
    const { alice, air, help, request } = await helpOpen();
    const me = alice.client.myNodeNum;

    alice.checkIns.checkOut();
    await tick(2_000);
    expect(onAir(air, AppMessageType.HelpEnded)).toEqual([
      expect.objectContaining({ sender: me, ackedId: request.id }),
    ]);
    expect(help.current?.status).toBe('cancelled');
    expect(help.saved).toBeNull();
    expect(alice.privacy.helpOpen).toBe(false);
    expect(precisions(alice.radio)).toEqual(ZEROS);

    const positions = positionsFrom(air, me);
    alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(3 * LOCATION_SHARE_INTERVAL_MS);
    expect(alice.checkIns.sharingLocation).toBe(false);
    expect(precisions(alice.radio)).toEqual(ZEROS);
    expect(alice.radio.broadcastOwnPosition()).toBe(false);
    expect(positionsFrom(air, me)).toBe(positions);
    expect(onAir(air, AppMessageType.CheckIn).at(-1)).not.toHaveProperty('pin');
    // Sent once: a later "I'm OK" has nothing left to end.
    help.cancel();
    await tick(2_000);
    expect(onAir(air, AppMessageType.HelpEnded)).toHaveLength(1);
    help.dispose();
  });

  it('a failed write never lands after a later one: a retry puts on what is wanted then', async () => {
    const { alice, help } = await checkedIn();
    const writes = alice.radio.adminLog.length;
    // The radio fails the write for the open request (32)...
    let refused = 0;
    alice.radio.refuseAdmin = (m) => m.payloadVariant.case === 'setChannel' && refused++ === 0;
    help.ask();
    await tick(50);
    // ...and the hunter says "I'm OK" (0) before it is tried again: 32 must never land after.
    help.cancel();
    await tick(5 * MINUTE_MS);
    expect(precisions(alice.radio)).toEqual(ZEROS);
    const shared = setChannels(alice.radio, writes).filter(
      (m) =>
        m.payloadVariant.case === 'setChannel' &&
        m.payloadVariant.value.settings?.moduleSettings?.positionPrecision,
    );
    expect(shared).toEqual([]);
    help.dispose();
  });

  it('a narrowing write the radio failed is tried again while connected, with no reboot', async () => {
    const { alice, help } = await helpOpen();
    const reboots = alice.radio.reboots;
    const writes = alice.radio.adminLog.length;
    alice.radio.refuseAdmin = (m) => m.payloadVariant.case === 'setChannel';
    help.cancel();
    await tick(3 * MINUTE_MS);
    expect(precisions(alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);
    alice.radio.refuseAdmin = undefined;
    await tick(2 * CORE_CONFIG.sharingRetry.maxMs);
    expect(precisions(alice.radio)).toEqual(ZEROS);
    expect(alice.radio.reboots).toBe(reboots);
    expect(transactions(alice.radio, writes)).toEqual([]);
    // Then it stops: nothing more to write.
    const done = alice.radio.adminLog.length;
    await tick(10 * MINUTE_MS);
    expect(alice.radio.adminLog.length).toBe(done);
    help.dispose();
  });

  it('a zone-only check-in checks the radio: one left sharing goes to 0 (a lone set_channel)', async () => {
    const { alice } = await club();
    // Left at 32 from before (a write that never took, an app relaunched meanwhile).
    for (const c of [alice.radio.channels[0], alice.client.channels.get(0)]) {
      c!.settings!.moduleSettings!.positionPrecision = HUNT_POSITION_PRECISION;
    }
    const reboots = alice.radio.reboots;
    const writes = alice.radio.adminLog.length;
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(2_000);
    expect(alice.checkIns.sharingLocation).toBe(false);
    expect(precisions(alice.radio)).toEqual(ZEROS);
    expect(alice.radio.adminLog.slice(writes).map((m) => m.payloadVariant.case)).toEqual([
      'setChannel',
    ]);
    expect(alice.radio.reboots).toBe(reboots);
  });
});

describe('receivers', () => {
  it("a zone-only CheckIn forgets the hunter's position and later stock positions are not drawn", async () => {
    const { alice, bob } = await club({ policy: 'exact' });
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(2_000);
    const node = alice.client.myNodeNum;
    expect(bob.client.nodes.get(node)?.position).toBeDefined();

    // The club changes to Zone only: Alice's phone narrows at once.
    alice.privacy.setPolicy('zone');
    await tick(2_000);
    expect(bob.board.get(node)).toMatchObject({
      share: 'zone',
      propertyId: NORTH_FARM,
      zoneId: CREEK_BOTTOM,
    });
    expect(bob.board.get(node)).not.toHaveProperty('pin');
    expect(bob.client.nodes.get(node)?.position).toBeUndefined();

    // A relay replaying an old position, or a radio still set to share: kept, never drawn.
    alice.radio.gps = { lat: HOME.lat + 0.01, lon: HOME.lon };
    alice.radio.channels[0]!.settings!.moduleSettings!.positionPrecision = 32;
    expect(alice.radio.broadcastOwnPosition()).toBe(true);
    await tick(1_000);
    const heard = bob.client.nodes.get(node)!;
    expect(heard.position).toBeDefined();
    expect(positionShown(bob.board.get(node)!, heard.positionAt!)).toBe(false);
  });

  it('ZonePresence moves the hunter; a late, older one never moves them back', async () => {
    const { alice, bob } = await club();
    alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(2_000);
    const node = alice.client.myNodeNum;
    const send = (time: number, where: ZoneWhere) =>
      alice.client.sendAppMessage(
        { type: AppMessageType.ZonePresence, id: time, sender: node, time, ...where },
        { wantAck: false },
      );
    const t = Math.floor(Date.now() / 1000);
    send(t + 60, { propertyId: NORTH_FARM, zoneId: RIDGE });
    await tick(1_000);
    expect(bob.board.get(node)).toMatchObject({ zoneId: RIDGE, zoneSentAt: t + 60 });
    send(t + 30, { propertyId: NORTH_FARM, zoneId: CREEK_BOTTOM });
    await tick(1_000);
    expect(bob.board.get(node)!.zoneId).toBe(RIDGE);
    // Off the property: both ids gone.
    send(t + 90, {});
    await tick(1_000);
    expect(bob.board.get(node)).not.toHaveProperty('zoneId');
    expect(bob.board.get(node)).not.toHaveProperty('propertyId');
    // Heard just now: zone freshness reads from it.
    expect(Date.now() - bob.board.get(node)!.zoneHeardAt!).toBeLessThanOrEqual(1_000);
  });

  it('a ZonePresence from someone not checked in zone only is ignored', async () => {
    const { alice, bob } = await club({ policy: 'exact' });
    alice.client.sendAppMessage(
      {
        type: AppMessageType.ZonePresence,
        id: 5,
        sender: alice.client.myNodeNum,
        zoneId: RIDGE,
      },
      { wantAck: false },
    );
    await tick(1_000);
    expect(bob.board.get(alice.client.myNodeNum)).toBeUndefined();
  });
});

describe('ZonePresence: dwell and keep-alive', () => {
  async function zoneOnlyAlice() {
    const c = await club();
    c.alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(1_000);
    const sender = new ZonePresenceSender(c.alice.ctx, { checkIns: c.alice.checkIns });
    const presences = () => onAir(c.air, AppMessageType.ZonePresence);
    return { ...c, sender, presences };
  }
  const { dwellMs, keepAliveMs } = CORE_CONFIG.zonePresence;
  const ridge = { propertyId: NORTH_FARM, zoneId: RIDGE };
  const creek = { propertyId: NORTH_FARM, zoneId: CREEK_BOTTOM };

  it('a new zone is said only after 30 s and two fixes, whichever is later', async () => {
    const { alice, sender, presences } = await zoneOnlyAlice();
    sender.fix(ridge);
    await tick(dwellMs - SECOND_MS);
    expect(presences()).toHaveLength(0);
    // 30 s passed, but only one fix: nothing.
    await tick(2 * SECOND_MS);
    expect(presences()).toHaveLength(0);
    sender.fix(ridge);
    await tick(500);
    expect(presences()).toEqual([
      expect.objectContaining({ propertyId: NORTH_FARM, zoneId: RIDGE }),
    ]);
    expect(alice.checkIns.current?.where).toEqual(ridge);

    // Two quick fixes in a new zone: said at 30 s, not before.
    sender.fix(creek);
    await tick(5 * SECOND_MS);
    sender.fix(creek);
    await tick(20 * SECOND_MS);
    expect(presences()).toHaveLength(1);
    await tick(6 * SECOND_MS);
    expect(presences()).toHaveLength(2);
    expect(presences()[1]).toMatchObject(creek);
    sender.dispose();
  });

  it('walking a zone line (flapping between two zones) says nothing', async () => {
    const { sender, presences } = await zoneOnlyAlice();
    for (let i = 0; i < 12; i++) {
      sender.fix(i % 2 ? creek : ridge);
      await tick(10 * SECOND_MS);
    }
    expect(presences()).toHaveLength(0);
    sender.dispose();
  });

  it('a keep-alive every 10 min with a fix; none after 10 min without one', async () => {
    const { sender, presences } = await zoneOnlyAlice();
    await tick(keepAliveMs - SECOND_MS);
    expect(presences()).toHaveLength(0);
    await tick(2 * SECOND_MS);
    expect(presences()).toEqual([expect.objectContaining(creek)]);
    // No fix for longer than the keep-alive: nothing, so others see the zone go stale.
    await tick(keepAliveMs);
    expect(presences()).toHaveLength(1);
    await tick(keepAliveMs);
    expect(presences()).toHaveLength(1);
    // A fix again: the next keep-alive goes out.
    sender.fix(creek);
    await tick(keepAliveMs);
    expect(presences()).toHaveLength(2);
    sender.dispose();
  });

  it('with locate, the phone looks where it is every 15 s while zone only, and stops after', async () => {
    const c = await club();
    c.alice.checkIns.checkIn({ mode: CheckInMode.Moving, pin: HOME });
    await tick(1_000);
    const locate = jest.fn(async () => ridge);
    const sender = new ZonePresenceSender(c.alice.ctx, { checkIns: c.alice.checkIns, locate });
    const { fixEveryMs } = CORE_CONFIG.zonePresence;
    await tick(dwellMs + 2 * fixEveryMs);
    expect(onAir(c.air, AppMessageType.ZonePresence)).toEqual([expect.objectContaining(ridge)]);
    c.alice.checkIns.checkOut();
    await tick(1_000);
    const asked = locate.mock.calls.length;
    await tick(4 * fixEveryMs);
    expect(locate).toHaveBeenCalledTimes(asked);
    sender.dispose();
  });

  it('nothing at all under exact sharing, or once checked out', async () => {
    const { alice, sender, presences } = await zoneOnlyAlice();
    alice.privacy.setShowExact(true);
    await tick(1_000);
    sender.fix(ridge);
    await tick(2 * keepAliveMs);
    sender.fix(ridge);
    await tick(dwellMs);
    expect(presences()).toHaveLength(0);
    alice.privacy.setShowExact(false);
    await tick(1_000);
    alice.checkIns.checkOut();
    await tick(2 * keepAliveMs);
    expect(presences()).toHaveLength(0);
    sender.dispose();
  });
});

describe('harvest shares under Zone only', () => {
  /** A buck taken from Creek Stand, as the phone logged it from the check-in. */
  const buck: HarvestToShare = {
    species: 'Deer',
    sex: 'male',
    note: '8 point',
    placement: { mode: CheckInMode.Stand, standId: CREEK_STAND, pin: HOME },
  };
  type Club = Awaited<ReturnType<typeof club>>;
  const sharer = (p: Club['alice']) =>
    new HarvestSharer(p.ctx, { privacy: p.privacy, checkIns: p.checkIns, zoneOf });
  /** Every pin, stand id and position that left Alice's phone, from the air itself. */
  const exactOnAir = (air: Club['air'], from: number) => ({
    positions: positionsFrom(air, from),
    pins: onAir(air, AppMessageType.HarvestShare).filter((m) => m.pin || m.standId).length,
  });

  async function sharedFromStand(policy: 'exact' | 'zone', addExactSpot?: boolean) {
    const c = await club({ policy });
    c.alice.checkIns.checkIn({ mode: CheckInMode.Stand, standId: CREEK_STAND, pin: HOME });
    await tick(1_000);
    await settle(sharer(c.alice).share(buck, 0, { addExactSpot }).result);
    return { ...c, sent: onAir(c.air, AppMessageType.HarvestShare) };
  }

  it('sends the zone by default: no pin, no stand id, and no position leaves the phone', async () => {
    const { alice, air, sent } = await sharedFromStand('zone');
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toHaveProperty('pin');
    expect(sent[0]).not.toHaveProperty('standId');
    expect(sent[0]).toMatchObject({
      species: 'Deer',
      note: '8 point',
      mode: CheckInMode.Stand,
      propertyId: NORTH_FARM,
      zoneId: CREEK_BOTTOM,
      share: LOCATION_SHARE_CODES.zone,
    });
    expect(exactOnAir(air, alice.client.myNodeNum)).toEqual({ positions: 0, pins: 0 });
  });

  it('Add exact spot sends the stand and pin for that one share; the next is the zone again', async () => {
    const { alice, sent } = await sharedFromStand('zone', true);
    expect(sent[0]).toMatchObject({ standId: CREEK_STAND, pin: { lat: HOME.lat, lon: HOME.lon } });
    expect(sent[0]).not.toHaveProperty('share');
    expect(alice.checkIns.share).toBe('zone');
    const s = sharer(alice);
    expect(s.sharing({ addExactSpot: true })).toBe('exact');
    expect(s.sharing()).toBe('zone');
  });

  it('Show my exact location on: exact, as for check-ins', async () => {
    const { alice, air } = await club({ policy: 'zone' });
    alice.privacy.setShowExact(true);
    await settle(sharer(alice).share(buck, 0).result);
    expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({ standId: CREEK_STAND });
  });

  it('under Exact nothing changes: the stand and pin, and no share field', async () => {
    const { sent } = await sharedFromStand('exact');
    expect(sent[0]).toMatchObject({ standId: CREEK_STAND, pin: { lat: HOME.lat, lon: HOME.lon } });
    expect(sent[0]).not.toHaveProperty('share');
    expect(sent[0]).not.toHaveProperty('propertyId');
  });

  it('off every property: share = zone with neither id', async () => {
    const { alice, air } = await club({ policy: 'zone' });
    const offGround = new HarvestSharer(alice.ctx, { privacy: alice.privacy, zoneOf: () => ({}) });
    await settle(offGround.share(buck, 0).result);
    const [sent] = onAir(air, AppMessageType.HarvestShare);
    expect(sent).toEqual(
      expect.not.objectContaining({
        propertyId: expect.anything(),
        zoneId: expect.anything(),
        pin: expect.anything(),
        standId: expect.anything(),
      }),
    );
    expect(sent!.share).toBe(LOCATION_SHARE_CODES.zone);
  });

  it('a harvest logged while not checked in says no place at all', async () => {
    const { alice, air } = await club({ policy: 'zone' });
    await settle(sharer(alice).share({ species: 'Turkey', sex: 'male' }, 0).result);
    const [sent] = onAir(air, AppMessageType.HarvestShare);
    expect(sent).toMatchObject({ species: 'Turkey' });
    for (const field of ['mode', 'pin', 'standId', 'propertyId', 'zoneId', 'share'])
      expect(sent).not.toHaveProperty(field);
  });

  describe('shared later: the zone where it was logged, never where the phone is now', () => {
    let zoneNow = CREEK_BOTTOM;
    const movingZoneOf = (): ZoneWhere => ({ propertyId: NORTH_FARM, zoneId: zoneNow });
    const onTheMove: HarvestToShare = {
      species: 'Deer',
      sex: 'male',
      placement: { mode: CheckInMode.Moving, pin: HOME },
    };
    async function loggedThenMoved(policy: 'exact' | 'zone') {
      zoneNow = CREEK_BOTTOM;
      const c = await club({ policy });
      const s = new HarvestSharer(c.alice.ctx, { privacy: c.alice.privacy, zoneOf: movingZoneOf });
      const logged = { ...onTheMove, where: s.whereToKeep(onTheMove) };
      zoneNow = RIDGE;
      return { ...c, s, logged };
    }

    it('logged on the move in Creek Bottom, shared from the Ridge: Creek Bottom is sent', async () => {
      const { air, s, logged } = await loggedThenMoved('zone');
      expect(s.whereOf(logged)).toEqual({ propertyId: NORTH_FARM, zoneId: CREEK_BOTTOM });
      await settle(s.share(logged, 0).result);
      expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({
        mode: CheckInMode.Moving,
        propertyId: NORTH_FARM,
        zoneId: CREEK_BOTTOM,
        share: LOCATION_SHARE_CODES.zone,
      });
    });

    it('kept as off every property: still off, wherever the phone is now', async () => {
      const { air, s } = await loggedThenMoved('zone');
      await settle(s.share({ ...onTheMove, where: {} }, 0).result);
      const [sent] = onAir(air, AppMessageType.HarvestShare);
      expect(sent).not.toHaveProperty('zoneId');
      expect(sent).not.toHaveProperty('propertyId');
      expect(sent!.share).toBe(LOCATION_SHARE_CODES.zone);
    });

    it('logged on the move with no fix: nothing kept (not "off"), so a share uses the zone then', async () => {
      const { air, alice } = await loggedThenMoved('zone');
      let fix = false;
      const s = new HarvestSharer(alice.ctx, {
        privacy: alice.privacy,
        zoneOf: () => (fix ? movingZoneOf() : undefined),
      });
      const noFix = { ...onTheMove, placement: { mode: CheckInMode.Moving } };
      expect(s.whereToKeep(noFix)).toBeUndefined();
      fix = true;
      await settle(s.share(noFix, 0).result);
      expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({ zoneId: RIDGE });
    });

    it('a harvest logged before the zone was kept falls back to the zone now', async () => {
      const { air, s } = await loggedThenMoved('zone');
      await settle(s.share(onTheMove, 0).result);
      expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({ zoneId: RIDGE });
    });

    it('under Exact the kept zone changes nothing: the pin, no zone, no share field', async () => {
      const { air, s, logged } = await loggedThenMoved('exact');
      await settle(s.share(logged, 0).result);
      const [sent] = onAir(air, AppMessageType.HarvestShare);
      expect(sent).toMatchObject({ pin: { lat: HOME.lat, lon: HOME.lon } });
      for (const field of ['share', 'propertyId', 'zoneId']) expect(sent).not.toHaveProperty(field);
    });
  });

  it('the club went back to Exact mid-hunt: a share keeps to the zone until the next check-in', async () => {
    const { alice, air } = await club({ policy: 'zone' });
    alice.checkIns.checkIn({ mode: CheckInMode.Stand, standId: CREEK_STAND, pin: HOME });
    await tick(1_000);
    alice.privacy.setPolicy('exact');
    await settle(sharer(alice).share(buck, 0).result);
    expect(onAir(air, AppMessageType.HarvestShare)[0]).toMatchObject({
      share: LOCATION_SHARE_CODES.zone,
    });
  });
});

describe('policy changes', () => {
  it('Exact → Zone only narrows at once; Zone only → Exact waits for the next check-in', async () => {
    const { alice, air } = await club({ policy: 'exact' });
    const sharing = collect(alice.checkIns, 'locationSharing');
    alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(2_000);
    expect(precisions(alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);

    alice.privacy.setPolicy('zone');
    await tick(2_000);
    expect(alice.checkIns.share).toBe('zone');
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    expect(onAir(air, AppMessageType.CheckIn).at(-1)).toMatchObject({
      share: LOCATION_SHARE_CODES.zone,
    });
    expect(sharing).toEqual([true, false]);

    // Back to Exact mid-hunt: still zone only, and the phone says so.
    const sent = onAir(air, AppMessageType.CheckIn).length;
    alice.privacy.setPolicy('exact');
    await tick(2_000);
    expect(alice.checkIns.share).toBe('zone');
    expect(alice.checkIns.policyWaiting).toBe(true);
    expect(POLICY_WIDENED_NOTICE).toMatch(/next check-in/);
    expect(onAir(air, AppMessageType.CheckIn)).toHaveLength(sent);
    expect(precisions(alice.radio)).toEqual(Array(8).fill(0));
    // A mode change is the same outing: still zone only.
    alice.checkIns.checkIn({ mode: CheckInMode.Moving });
    await tick(2_000);
    expect(alice.checkIns.share).toBe('zone');

    // Next check-in: exact.
    alice.checkIns.checkOut();
    await tick(2_000);
    alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
    await tick(2_000);
    expect(alice.checkIns.share).toBe('exact');
    expect(alice.checkIns.policyWaiting).toBe(false);
    expect(precisions(alice.radio)[0]).toBe(HUNT_POSITION_PRECISION);
  });

  it('a check-in kept from before (relaunch) narrows when the club is Zone only now', async () => {
    const { alice } = await club({ policy: 'zone' });
    alice.checkIns.restore({
      placement: { mode: CheckInMode.Spot, pin: HOME },
      messageId: 99,
      checkedInAt: T0,
      modeSince: T0,
    });
    await tick(2_000);
    expect(alice.checkIns.share).toBe('zone');
    expect(alice.checkIns.sharingLocation).toBe(false);
  });

  it('StandListVersion carries the policy; Zone only from the version held, never an older one', async () => {
    const { alice, bob } = await club({ policy: 'exact' });
    const watchA = new StandListWatch(alice.ctx, 0);
    const watchB = new StandListWatch(bob.ctx, 0);
    const heard = collect(watchB, 'policy');
    watchA.announce(T0, 'zone');
    await tick(1_000);
    expect(heard).toEqual([expect.objectContaining({ policy: 'zone' })]);
    // Same version again saying Zone only (another admin's phone): narrowing is never late.
    watchA.announce(T0, 'zone');
    await tick(1_000);
    expect(heard).toHaveLength(2);
    // An older version saying Exact is not news.
    watchA.announce(T0 - MINUTE_MS, 'exact');
    await tick(1_000);
    expect(heard).toHaveLength(2);
    // Nor is a stale or replayed Zone only from before the version held.
    watchA.announce(T0 - MINUTE_MS, 'zone');
    await tick(1_000);
    expect(heard).toHaveLength(2);
    // A newer one is, either way.
    watchA.announce(T0 + MINUTE_MS, 'exact');
    await tick(1_000);
    expect(heard.map((e) => e.policy)).toEqual(['zone', 'zone', 'exact']);
    watchA.dispose();
    watchB.dispose();
  });
});

it('an overdue zone-only hunter: the alert names their last zone only, never a point', async () => {
  const { alice, bob, air } = await club();
  const monitor = (p: typeof alice) =>
    new OverdueMonitor(p.ctx, {
      checkIns: p.checkIns,
      board: p.board,
      sun: fixedSun(),
      config: { alertJitterMs: 0 },
    }).start();
  const monitors = [monitor(alice), monitor(bob)];
  alice.checkIns.checkIn({ mode: CheckInMode.Spot, pin: HOME });
  await tick(2_000);
  // Past sunset + grace + the self prompt: Alice's own phone alerts.
  await tick(12 * 60 * MINUTE_MS);
  const alerts = onAir(air, AppMessageType.OverdueAlert);
  expect(alerts.length).toBeGreaterThan(0);
  for (const a of alerts) {
    expect(a).not.toHaveProperty('pin');
    expect(a).toMatchObject({ propertyId: NORTH_FARM, zoneId: CREEK_BOTTOM });
  }
  monitors.forEach((m) => m.stop());
});
