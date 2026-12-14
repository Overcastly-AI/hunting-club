import {
  CheckInBoard,
  ChannelHeard,
  CheckInController,
  DeliveryTracker,
  HarvestSharer,
  HelpInbox,
  HelpRequester,
  LocationPrivacy,
  LocationShare,
  MemoryPartyStore,
  MemorySafetyStore,
  OverdueMonitor,
  PartyService,
  ReceiptService,
  SafetyKeeper,
  StandListWatch,
  ZonePresenceSender,
  heardInParty,
  heardOutsideParty,
  type CoreContext,
  type PartyOfPacket,
  type Placement,
  type ZoneWhere,
} from '@huntclub/core';
import type { LatLon, MeshClient, Unsubscribe } from '@huntclub/mesh';

import { recordCaught } from '../crash/recordCaught';
import type { PositionFixes } from './positionFixes';
import { PRIMARY_CHANNEL } from './radioLink';
import type { RadioServicesOptions } from './radioServicesOptions';

/** What the core services ask of RadioServices, read when they need it (never at the start). */
type CoreHooks = {
  /** Where our check-in is on the club's ground (a zone-only CheckIn says only this). */
  zoneOf: (placement: Placement) => ZoneWhere | undefined;
  /** Which property and zone the freshest fix puts us in (ZonePresence), never a point sent. */
  locate: () => Promise<ZoneWhere | undefined>;
  /** Which party a packet was heard in (PartyService.partyOf). */
  partyOf: PartyOfPacket;
  fixes: PositionFixes;
  /** Where we are for our own sunset ("Still out?"), never sent. */
  selfPlace: () => LatLon | undefined;
  /** The overdue grace time at the start: the club's (admin-set), else the party's. */
  graceMinutes: number;
};

/** The core context and settings every stage below reads, from the services' options. */
type Setup = {
  ctx: CoreContext;
  options: RadioServicesOptions;
  /** The phone belongs to a club (`options.club` given). */
  club: boolean;
  hooks: CoreHooks;
};

function setupOf(client: MeshClient, options: RadioServicesOptions, hooks: CoreHooks): Setup {
  // Everything else in the options is the core context (now, random, timers, logger).
  const {
    names,
    receipts,
    helpSchedule,
    deliveryConfig,
    partyConfig,
    sun,
    partyStore,
    safetyStore,
    phoneFix,
    club,
    hiddenClubChannels,
    audience,
    graceMinutes,
    ...context
  } = options;
  return { ctx: { ...context, client }, options, club: club !== undefined, hooks };
}

/** Check-ins and what they share: the club's location policy, and our zone (club only). */
function checkInServices({ ctx, options, club, hooks }: Setup) {
  const clubInfo = options.club;
  const privacy = new LocationPrivacy({
    ...(clubInfo?.locationPolicy ? { policy: clubInfo.locationPolicy } : {}),
    showExact: clubInfo?.showExact ?? false,
  });
  const checkIns = new CheckInController(ctx, {
    clubModes: club,
    privacy,
    zoneOf: hooks.zoneOf,
  });
  const zonePresence = club
    ? new ZonePresenceSender(ctx, { checkIns, locate: hooks.locate })
    : null;
  return { privacy, checkIns, zonePresence };
}

type CheckInServices = ReturnType<typeof checkInServices>;

/** What is heard and sent on the mesh: the board, receipts, delivery and harvest shares. */
function meshServices({ ctx, options, hooks }: Setup, { privacy, checkIns }: CheckInServices) {
  // What was heard on a party's channel is noted as that party's (heardIn.ts): it goes when we
  // leave the party, or at the start once we are in another one or none.
  const board = new CheckInBoard(ctx, hooks.partyOf);
  const receipts = new ReceiptService(ctx, options.receipts).start();
  const delivery = new DeliveryTracker(ctx.client);
  const heard = new ChannelHeard(ctx, options.deliveryConfig);
  // A harvest share follows the same policy, Show my exact location and zone rule as check-ins.
  const sharer = new HarvestSharer(ctx, { privacy, checkIns, zoneOf: hooks.zoneOf });
  return { board, receipts, delivery, heard, sharer };
}

/** The party (free, or inside a club) and position sharing while checked in. */
function partyServices({ ctx, options, hooks }: Setup, { checkIns }: CheckInServices) {
  const { club: clubInfo, partyStore, partyConfig, phoneFix } = options;
  const party = new PartyService(ctx, {
    store: partyStore ?? new MemoryPartyStore(),
    sharingLocation: () => checkIns.sharingLocation,
    // A saved party the phone could not read or rewrite: kept in the error log (scrubbed).
    reportError: (error) => recordCaught(error),
    ...(partyConfig ? { config: partyConfig } : {}),
    // Inside a club, a party is a secondary channel next to the club's (no cap).
    ...(clubInfo?.channelSet ? { clubChannelSet: clubInfo.channelSet } : {}),
    // A club without its channels here: no party may take the club's primary channel (R7).
    ...(clubInfo && !clubInfo.channelSet ? { clubChannelsMissing: true } : {}),
  });
  const restored = party.restore();
  const location = new LocationShare(ctx, {
    checkIns,
    applyProfile: (opts) => party.applyProfile(opts),
    profileWrite: (opts) => party.profileWrite(opts),
    // What the phone finds is kept as our last fix too (Ask for a Hand, our sunset).
    ...(phoneFix ? { phoneFix: () => hooks.fixes.phoneFix() } : {}),
  }).start();
  return { party, restored, location };
}

/** Ask for a Hand, others' asks, the club's stand list and the overdue alert. */
function helpServices(
  { ctx, options, club, hooks }: Setup,
  { checkIns }: CheckInServices,
  { board }: ReturnType<typeof meshServices>,
) {
  const { helpSchedule, sun } = options;
  const help = new HelpRequester(ctx, {
    // The freshest we have at once (never waited for), even old; each copy looks again.
    getLocation: () => hooks.fixes.latestFix(),
    // The freshest of the radio's fix and the phone's (if allowed), never waited for.
    locate: () => hooks.fixes.findFix({ askPhone: true }),
    checkIns,
    ...(helpSchedule ? { schedule: helpSchedule } : {}),
  });
  const helpInbox = new HelpInbox(ctx, board, helpSchedule, hooks.partyOf);
  const standList = club ? new StandListWatch(ctx, PRIMARY_CHANNEL) : null;
  const overdue = new OverdueMonitor(ctx, {
    checkIns,
    board,
    config: { graceMinutes: hooks.graceMinutes },
    // "Still out?" never needs the radio: our sunset from the phone's fix or our stand.
    selfPlace: hooks.selfPlace,
    ...(sun ? { sun } : {}),
  }).start();
  return { help, helpInbox, standList, overdue };
}

/**
 * Every core service for one radio link, in the order they start (their timers and mesh
 * listeners run in this order), with the SafetyKeeper that keeps their safety state.
 */
export function createCoreServices(
  client: MeshClient,
  options: RadioServicesOptions,
  hooks: CoreHooks,
) {
  const setup = setupOf(client, options, hooks);
  const checkIn = checkInServices(setup);
  const mesh = meshServices(setup, checkIn);
  const party = partyServices(setup, checkIn);
  const help = helpServices(setup, checkIn, mesh);
  const club = setup.club;
  const safety = new SafetyKeeper({
    store: options.safetyStore ?? new MemorySafetyStore(),
    checkIns: checkIn.checkIns,
    help: help.help,
    overdue: help.overdue,
    board: mesh.board,
    helpInbox: help.helpInbox,
    receipts: mesh.receipts,
    group: options.club?.clubId ?? 'party',
    // A free party's board is all the party's; in a club only what came on the party's channel.
    stale: party.party.restored.then((p) => heardOutsideParty(p, { wholeBoard: !club })),
  });
  // A free party's board is the party's: leaving it forgets what was heard in it and ends our
  // check-in to it. A club's board is the club's, whatever party there is inside it: leaving a
  // party there forgets only what was heard on the party's channel (party members outside the
  // club), and our check-in and Ask for a Hand, which went to the whole club, stay.
  const offPartyLeft: Unsubscribe = party.party.on('left', ({ id, refused }) => {
    void safety.leaveGroup(
      club ? { checkOut: false, heard: heardInParty(id) } : { checkOut: !refused },
    );
  });
  return { ...checkIn, ...mesh, ...party, ...help, safety, offPartyLeft };
}
