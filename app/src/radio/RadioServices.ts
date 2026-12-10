import {
  CLUB_PARTY_CHANNEL,
  CORE_CONFIG,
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
  OverdueMonitor,
  PartyService,
  ReceiptService,
  SafetyKeeper,
  MemorySafetyStore,
  StandListWatch,
  ZonePresenceSender,
  type CoreConfig,
  ChannelApplyError,
  PartyError,
  type CoreContext,
  type MeshIdRenumbering,
  type PartyStore,
  type SafetyStore,
  type SunApi,
  radioHasChannelSet,
  heardInParty,
  heardOutsideParty,
  type PartyOfPacket,
  type Placement,
  type ZoneWhere,
} from '@huntclub/core';
import {
  Emitter,
  sameChannelSet,
  type ChannelSet,
  type LatLon,
  type MeshClient,
  type PhonePosition,
} from '@huntclub/mesh';
import { classifyFreshness, positionAge, type LocationPolicy } from '@huntclub/shared';

import type { BoardRadio } from '../board/BoardRadio';
import type { ChatRadio } from '../chat/ChatRadio';
import type { CheckInRadio } from '../checkin/CheckInRadio';
import {
  clubPlaceNames,
  placementWhere,
  zoneWhereAt,
  type ClubProperty,
  type ClubZone,
  type ClubStand,
} from '../checkin/placement';
import type { Audience } from '../domain/audience';
import type { HarvestRadio } from '../harvest/HarvestRadio';
import { memberIdentity, nodePosition, type MapNames, type MapRadio } from '../map/meshMapData';
import type { SafetyRadio } from '../safety/SafetyRadio';
import { PRIMARY_CHANNEL } from './RadioController';

/**
 * The club this phone hunts with, from the club layer (app/src/club): stands and
 * zones with mesh ids, the admin's overdue grace time, and the club channels.
 */
export type RadioClub = {
  clubId: string;
  graceMinutes: number;
  stands: readonly ClubStand[];
  zones: readonly ClubZone[];
  /** The club's properties with mesh ids: which property and zone a point is in (Zone only). */
  properties?: readonly ClubProperty[];
  /** The club's location policy as this phone knows it (default Exact). */
  locationPolicy?: LocationPolicy;
  /** Show my exact location, the hunter's own choice under Zone only. */
  showExact?: boolean;
  /**
   * From the Club QR code (or, for an admin, the club API); put on the radio when its primary
   * channel isn't the club's.
   */
  channelSet?: ChannelSet;
  /**
   * Places the club sync just gave another mesh id (club/edits.ts Renumbered): a check-in
   * there is announced again under the new id. Only on the load right after that sync.
   */
  renumbered?: MeshIdRenumbering;
};

/**
 * What a club reload can't change in place (RadioServices.setClub): which club (none, for a
 * free party), and whether its channels are on this phone (they decide the party's radio slot
 * and the check-in modes). Services are built again only when this changes, or the radio does.
 */
export function clubLinkKey(club: RadioClub | null | undefined): string {
  if (!club) return 'party';
  return `club:${club.clubId}:${club.channelSet ? 'channels' : 'no-channels'}`;
}

export type RadioServicesOptions = Omit<CoreContext, 'client'> & {
  /** Free party or club (a club given in `club` makes it 'club'). */
  audience: Audience;
  /** Overdue grace time (club: admin-set, taken from `club`). */
  graceMinutes: number;
  /** Set when the phone belongs to a club: club check-in, whole-club chat, the board. */
  club?: RadioClub;
  /**
   * Channels of clubs hidden from the signed-in account (another account's, saved on this
   * phone). Never put on the radio; with no club of its own, a radio still on one is moved
   * to the party's channel (or a fresh private one). Never logged.
   */
  hiddenClubChannels?: readonly ChannelSet[];
  /**
   * Names this phone knows beyond the club's stands and zones (those come from `club`, as it is
   * now: RadioServices.names). Checked first.
   */
  names?: MapNames;
  /** Test hooks: receipt policy and help retry schedule overrides. */
  receipts?: Partial<CoreConfig['receipts']>;
  helpSchedule?: Partial<CoreConfig['help']>;
  deliveryConfig?: Partial<CoreConfig['delivery']>;
  partyConfig?: Partial<CoreConfig['party']>;
  /** Sunrise and sunset for the overdue alert (default: calculated on the phone). */
  sun?: SunApi;
  /**
   * The phone's current GPS fix without ever asking for permission (null: not allowed or no
   * fix). Shared while checked in when the radio has no GPS fix of its own. Default: none.
   */
  phoneFix?: () => Promise<PhonePosition | null>;
  /** Where the free party is kept (the app: SQLite). Default: in memory. */
  partyStore?: PartyStore;
  /**
   * Where our check-in, an Ask for a Hand, "Still out?", the board's heard check-ins and others'
   * Ask for a Hand are kept (the app: SQLite), so new services (a relaunch, a new radio link,
   * another club) carry them on.
   * Default: in memory, for these services only.
   */
  safetyStore?: SafetyStore;
};

/** The fresher of two fixes (either may be missing). */
const freshest = <F extends { at: number }>(a: F | undefined, b: F | undefined): F | undefined =>
  a && b ? (b.at > a.at ? b : a) : (a ?? b);

const sameChannelSets = (a: readonly ChannelSet[] = [], b: readonly ChannelSet[] = []) =>
  a.length === b.length && a.every((set, i) => sameChannelSet(set, b[i]));

/**
 * How putting the hunt radio profile on the radio went: it matched ('already'), it was written
 * ('applied'), a hidden club's channel was taken off ('removed'), the radio has no region for the
 * hunter to set ('region-unset'), or it did not take ('failed': tried again at the next connect
 * and on retryRadioSetup()). 'checking' while it runs.
 */
export type RadioSetupStatus =
  'checking' | 'already' | 'applied' | 'removed' | 'failed' | 'region-unset';
type ChannelOutcome = Exclude<RadioSetupStatus, 'checking'>;

/** Automatic tries (each connect) after which only retryRadioSetup() tries again. */
const RADIO_SETUP_AUTO_TRIES = 3;

type ClubUpdate = Pick<RadioServicesOptions, 'club' | 'hiddenClubChannels'>;

export const DEFAULT_SERVICES_OPTIONS: RadioServicesOptions = {
  audience: 'party',
  graceMinutes: CORE_CONFIG.overdue.graceMinutes,
};

/**
 * Every core service for one radio link, created once in one place and
 * disposed when the link goes. The screens read them through the context
 * values below (CheckInRadio, SafetyRadio, ChatRadio, HarvestRadio, BoardRadio).
 *
 * A club reload (sync, an admin edit) never rebuilds them: setClub() takes the new stands,
 * zones, grace time and channels in place, so our check-in, an Ask for a Hand, a "Still out?"
 * prompt and the check-ins the board has heard all carry on. 'change' says the club-dependent
 * views (mapRadio, checkInRadio, boardRadio) were replaced.
 *
 * When they are built again (the app relaunched, a new radio link, another club or none), the
 * SafetyStore puts our check-in, an Ask for a Hand still unseen and "Still out?" back into the new
 * ones, and the board's heard check-ins and others' Ask for a Hand not closed yet too when the club
 * is the same (core SafetyKeeper).
 */
export class RadioServices extends Emitter<{ change: void }> {
  readonly checkIns: CheckInController;
  readonly board: CheckInBoard;
  readonly help: HelpRequester;
  /** Others' Ask for a Hand heard here, until the hunter closes them. */
  readonly helpInbox: HelpInbox;
  readonly overdue: OverdueMonitor;
  readonly receipts: ReceiptService;
  readonly delivery: DeliveryTracker;
  /** Radios heard on each channel lately: who a group message should reach. */
  readonly heard: ChannelHeard;
  readonly sharer: HarvestSharer;
  readonly party: PartyService;
  /** Keeps the safety state (SafetyStore) and put it back into these services at the start. */
  readonly safety: SafetyKeeper;
  /** Position sharing while checked in (radio setting, and the phone's fix). */
  readonly location: LocationShare;
  /** The club's stand list version on the club channel (club/StandListSync); none outside a club. */
  readonly standList: StandListWatch | null;
  /** The club's location policy, Show my exact location and an open Ask for a Hand. */
  readonly privacy: LocationPrivacy;
  /** Which zone we are in, said while sharing zone only (none outside a club). */
  readonly zonePresence: ZonePresenceSender | null;

  // The views of the club's stands, zones and grace time: replaced by setClub().
  mapRadio!: MapRadio;
  checkInRadio!: CheckInRadio;
  boardRadio!: BoardRadio;
  // Fixed for the services' life (the audience follows the club link: clubLinkKey).
  readonly safetyRadio: SafetyRadio;
  readonly chatRadio: ChatRadio;
  readonly harvestRadio: HarvestRadio;

  /** The club and hidden channels the services follow now (setClub). */
  private current: ClubUpdate;
  private readonly audience: Audience;
  /**
   * Member, stand and zone names for every mesh view (map, board, chat cards, safety alerts):
   * the club's stands and zones as they are now (setClub), so another hunter's check-in reads
   * "Creek Stand", never "Club stand", once this phone has the club's list.
   */
  readonly names: MapNames;
  /** The saved party put back (PartyService.restore): channel changes wait for it. */
  private readonly restored: Promise<unknown>;
  private disposed = false;
  private failedTries = 0;
  private readonly offReady: () => void;
  private readonly offPartyLeft: () => void;
  /** The freshest fix the phone found (ours or the phone's), for where a check-in is. */
  private lastFix: (LatLon & { at: number }) | undefined;

  /**
   * Settles once the radio carries the hunt radio profile (or failed: the radio keeps its old
   * settings): the account's club put on, a hidden club's taken off, role, position settings
   * and sharing. Checked again at every connect and after setClub(), one after another.
   */
  clubChannel: Promise<ChannelOutcome> = Promise.resolve('already');
  /** The last outcome of clubChannel, for the Club tab's radio status. */
  radioSetup: RadioSetupStatus = 'checking';

  constructor(
    readonly client: MeshClient,
    readonly options: RadioServicesOptions = DEFAULT_SERVICES_OPTIONS,
  ) {
    super();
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
      club: clubInfo,
      hiddenClubChannels,
      ...rest
    } = options;
    const { audience: partyAudience, graceMinutes: partyGrace, ...context } = rest;
    const ctx: CoreContext = { ...context, client };
    const club = clubInfo !== undefined;
    const audience: Audience = club ? 'club' : partyAudience;
    this.audience = audience;
    this.current = {
      ...(clubInfo ? { club: clubInfo } : {}),
      ...(hiddenClubChannels ? { hiddenClubChannels } : {}),
    };
    const graceMinutes = this.graceMinutes;

    this.privacy = new LocationPrivacy({
      ...(clubInfo?.locationPolicy ? { policy: clubInfo.locationPolicy } : {}),
      showExact: clubInfo?.showExact ?? false,
    });
    this.checkIns = new CheckInController(ctx, {
      clubModes: club,
      privacy: this.privacy,
      zoneOf: (placement) => this.zoneOf(placement),
    });
    this.zonePresence = club
      ? new ZonePresenceSender(ctx, { checkIns: this.checkIns, locate: () => this.locate() })
      : null;
    // What was heard on a party's channel is noted as that party's (heardIn.ts): it goes when we
    // leave the party, or at the start once we are in another one or none.
    const partyOf: PartyOfPacket = (packet) => this.party.partyOf(packet);
    this.board = new CheckInBoard(ctx, partyOf);
    this.receipts = new ReceiptService(ctx, receipts).start();
    this.delivery = new DeliveryTracker(client);
    this.heard = new ChannelHeard(ctx, deliveryConfig);
    // A harvest share follows the same policy, Show my exact location and zone rule as check-ins.
    this.sharer = new HarvestSharer(ctx, {
      privacy: this.privacy,
      checkIns: this.checkIns,
      zoneOf: (placement) => this.zoneOf(placement),
    });
    this.party = new PartyService(ctx, {
      store: partyStore ?? new MemoryPartyStore(),
      sharingLocation: () => this.checkIns.sharingLocation,
      ...(partyConfig ? { config: partyConfig } : {}),
      // Inside a club, a party is a secondary channel next to the club's (no cap).
      ...(clubInfo?.channelSet ? { clubChannelSet: clubInfo.channelSet } : {}),
      // A club without its channels here: no party may take the club's primary channel (R7).
      ...(clubInfo && !clubInfo.channelSet ? { clubChannelsMissing: true } : {}),
    });
    this.restored = this.party.restore();
    this.location = new LocationShare(ctx, {
      checkIns: this.checkIns,
      applyProfile: () => this.party.applyProfile(),
      profileWrite: () => this.party.profileWrite(),
      // What the phone finds is kept as our last fix too (Ask for a Hand, our sunset).
      ...(phoneFix ? { phoneFix: () => this.phoneFix() } : {}),
    }).start();
    this.help = new HelpRequester(ctx, {
      // The freshest we have at once (never waited for), even old; each copy looks again.
      getLocation: () => this.latestFix(),
      // The freshest of the radio's fix and the phone's (if allowed), never waited for.
      locate: () => this.findFix({ askPhone: true }),
      checkIns: this.checkIns,
      ...(helpSchedule ? { schedule: helpSchedule } : {}),
    });
    this.helpInbox = new HelpInbox(ctx, this.board, helpSchedule, partyOf);
    this.standList = club ? new StandListWatch(ctx, PRIMARY_CHANNEL) : null;
    this.overdue = new OverdueMonitor(ctx, {
      checkIns: this.checkIns,
      board: this.board,
      config: { graceMinutes },
      // "Still out?" never needs the radio: our sunset from the phone's fix or our stand.
      selfPlace: () => this.selfPlace(),
      ...(sun ? { sun } : {}),
    }).start();
    this.safety = new SafetyKeeper({
      store: safetyStore ?? new MemorySafetyStore(),
      checkIns: this.checkIns,
      help: this.help,
      overdue: this.overdue,
      board: this.board,
      helpInbox: this.helpInbox,
      receipts: this.receipts,
      group: clubInfo?.clubId ?? 'party',
      // A free party's board is all the party's; in a club only what came on the party's channel.
      stale: this.party.restored.then((party) => heardOutsideParty(party, { wholeBoard: !club })),
    });
    // A free party's board is the party's: leaving it forgets what was heard in it and ends our
    // check-in to it. A club's board is the club's, whatever party there is inside it: leaving a
    // party there forgets only what was heard on the party's channel (party members outside the
    // club), and our check-in and Ask for a Hand, which went to the whole club, stay.
    this.offPartyLeft = this.party.on('left', ({ id, refused }) => {
      void this.safety.leaveGroup(
        club ? { checkOut: false, heard: heardInParty(id) } : { checkOut: !refused },
      );
    });

    const place = () => clubPlaceNames(this.current.club);
    this.names = {
      ...names,
      stand: (id) => names?.stand?.(id) ?? place().stand?.(id),
      zone: (id) => names?.zone?.(id) ?? place().zone?.(id),
      property: (id) => names?.property?.(id) ?? place().property?.(id),
      get propertyCount() {
        return names?.propertyCount ?? place().propertyCount;
      },
    };
    // The primary channel is the party's, or the club's in a club; a party inside a
    // club is the secondary CLUB_PARTY_CHANNEL.
    const channelOf = (group: Audience) =>
      club && group === 'party' ? CLUB_PARTY_CHANNEL : PRIMARY_CHANNEL;
    const segmentOfChannel = (channel: number): Audience =>
      club && channel !== CLUB_PARTY_CHANNEL ? 'club' : 'party';
    this.buildClubViews();
    this.safetyRadio = {
      client,
      help: this.help,
      helpInbox: this.helpInbox,
      overdue: this.overdue,
      board: this.board,
      audience,
      names: this.names,
    };
    this.chatRadio = {
      client,
      delivery: this.delivery,
      board: this.board,
      audience,
      names: this.names,
      groupSize: (segment) => {
        // The party segment of a party (free, or inside a club): the others in it (a radio
        // refused as over capacity was heard, but is never a member).
        const party = this.party.current;
        if (segment === 'party' && party) return party.size - 1;
        // Otherwise the radios heard on its channel lately (never the whole node DB).
        return this.heard.count(channelOf(segment));
      },
      channelOf,
      segmentOfChannel,
      ...(ctx.random ? { random: ctx.random } : {}),
    };
    this.harvestRadio = { sharer: this.sharer, audience, channelOf, names: this.names };
    this.settleChannels();
    // Every connect (a reconnect, the radio back from a reboot): check the profile again.
    this.offReady = client.on('ready', () => {
      if (this.failedTries < RADIO_SETUP_AUTO_TRIES) this.settleChannels();
    });
  }

  /** The Club tab's "Try again": checks and writes the radio profile now. */
  retryRadioSetup(): Promise<ChannelOutcome> {
    this.failedTries = 0;
    this.settleChannels();
    return this.clubChannel;
  }

  /** The overdue grace time: the club's (admin-set), else the party's. */
  private get graceMinutes(): number {
    return this.current.club?.graceMinutes ?? this.options.graceMinutes;
  }

  /**
   * The club reloaded on the same radio link (same club: clubLinkKey): new stands, zones, grace
   * time or channels go into the live services. A renumbered place our check-in names is
   * announced again under its new id (once: after that the check-in names the new id). A new
   * club key is put on the radio. Returns false, changing nothing, when there is nothing new,
   * when disposed, or when the club link changed (the caller builds new services for that).
   */
  setClub(next: ClubUpdate): boolean {
    const prev = this.current;
    if (this.disposed || clubLinkKey(next.club) !== clubLinkKey(prev.club)) return false;
    if (next.club === prev.club && next.hiddenClubChannels === prev.hiddenClubChannels) {
      return false;
    }
    this.current = next;
    const club = next.club;
    this.privacy.setShowExact(club?.showExact ?? false);
    if (club?.locationPolicy) this.privacy.setPolicy(club.locationPolicy);
    if (club?.renumbered) this.checkIns.renumber(club.renumbered);
    this.overdue.setGraceMinutes(this.graceMinutes);
    // Only new channels (a reset key, a new preset) are put on the radio, never the same ones
    // read again.
    const newClubChannels = !sameChannelSet(club?.channelSet, prev.club?.channelSet);
    if (club?.channelSet && newClubChannels) this.party.setClubChannelSet(club.channelSet);
    if (newClubChannels || !sameChannelSets(next.hiddenClubChannels, prev.hiddenClubChannels)) {
      this.settleChannels();
    }
    this.buildClubViews();
    this.emit('change', undefined);
    return true;
  }

  /** Where our check-in is on the club's ground (a zone-only CheckIn says only this). */
  private zoneOf(placement: Placement): ZoneWhere | undefined {
    const club = this.current.club;
    if (!club) return undefined;
    const here = this.ownFix() ?? this.lastFix;
    return placementWhere({ ...club, properties: club.properties ?? [] }, placement, here);
  }

  /**
   * A fix taken at `at` still says where we are: the one freshness rule for positions
   * (@huntclub/shared freshness.ts, a fresh ring on the map).
   */
  private isFresh(at: number): boolean {
    const now = this.options.now?.() ?? Date.now();
    return classifyFreshness(positionAge(at, now)) === 'fresh';
  }

  /** Our radio's own position record, however old (under Zone only nothing refreshes it). */
  private radioFix(): (LatLon & { at: number }) | undefined {
    const mine = this.client.nodes.get(this.client.myNodeNum);
    const at = mine ? nodePosition(mine) : undefined;
    return at && { lat: at.lat, lon: at.lon, at: at.heardAt };
  }

  /** Our radio's own fresh GPS fix, if it has one. */
  private ownFix(): (LatLon & { at: number }) | undefined {
    const fix = this.radioFix();
    return fix && this.isFresh(fix.at) ? fix : undefined;
  }

  /** The freshest position we have, however old: the radio's record or the phone's last fix. */
  private latestFix(): (LatLon & { at: number }) | undefined {
    return freshest(this.radioFix(), this.lastFix);
  }

  /**
   * The phone's current fix, without ever asking for permission (null: not allowed or none). A
   * fresh one is kept as the last fix, newer than any kept before.
   */
  private async phoneFix(): Promise<PhonePosition | null> {
    const phone = (await this.options.phoneFix?.().catch(() => null)) ?? null;
    if (phone && this.isFresh(phone.time) && !this.disposed) {
      this.lastFix = freshest(this.lastFix, { lat: phone.lat, lon: phone.lon, at: phone.time });
    }
    return phone;
  }

  /**
   * Looks for a fresh fix: the radio's own, else the phone's GPS (with `askPhone`, the phone's too,
   * the fresher of the two). Kept as the last fix.
   */
  private async findFix({ askPhone = false } = {}): Promise<(LatLon & { at: number }) | undefined> {
    let fix = this.ownFix();
    if (!fix || askPhone) {
      const phone = await this.phoneFix();
      if (phone && this.isFresh(phone.time))
        fix = freshest(fix, { lat: phone.lat, lon: phone.lon, at: phone.time });
    }
    if (fix && !this.disposed) this.lastFix = freshest(this.lastFix, fix);
    return fix;
  }

  /**
   * Where we are for our own sunset ("Still out?") when the check-in has no pin and the radio is
   * not linked: the freshest fix we have, else our stand's place. Never sent.
   */
  private selfPlace(): LatLon | undefined {
    const fix = this.latestFix();
    if (fix) return fix;
    const placement = this.checkIns.current?.placement;
    const standId = placement && 'standId' in placement ? placement.standId : undefined;
    return this.current.club?.stands.find((s) => s.meshId === standId)?.position;
  }

  /** Which property and zone the freshest fix puts us in (ZonePresence), never a point sent. */
  private async locate(): Promise<ZoneWhere | undefined> {
    const club = this.current.club;
    const fix = await this.findFix();
    if (!fix || !club || this.disposed) return undefined;
    return zoneWhereAt({ properties: club.properties ?? [], zones: club.zones }, fix);
  }

  /** The views that carry the club's stands, zones and grace time (new objects each time). */
  private buildClubViews(): void {
    const club = this.current.club;
    const graceMinutes = this.graceMinutes;
    this.mapRadio = {
      client: this.client,
      board: this.board,
      helpInbox: this.helpInbox,
      ...(club ? { stands: club.stands, zones: club.zones } : {}),
    };
    this.checkInRadio = {
      checkIns: this.checkIns,
      audience: this.audience,
      graceMinutes,
      ...(club
        ? {
            club: {
              stands: club.stands,
              zones: club.zones,
              board: this.board,
              nameOf: (node: number) =>
                memberIdentity(this.client.nodes.get(node), node, this.names).displayName,
              me: () => this.client.myNodeNum,
            },
            sharing: this.checkIns,
          }
        : {}),
    };
    this.boardRadio = {
      ...this.mapRadio,
      graceMinutes,
      stands: club?.stands ?? [],
      names: this.names,
    };
  }

  /**
   * The account's own club replaces whatever the radio had; with none, a hidden club's
   * channel is taken off so only the party's is used. Runs after the check before it.
   */
  private settleChannels(): void {
    const { club, hiddenClubChannels } = this.current;
    const hidden = club?.channelSet ? [] : (hiddenClubChannels ?? []);
    this.setRadioSetup('checking');
    this.clubChannel = this.clubChannel
      .then(() => this.ensureProfile(hidden))
      .then((outcome) => {
        this.failedTries = outcome === 'failed' ? this.failedTries + 1 : 0;
        this.setRadioSetup(outcome);
        return outcome;
      });
  }

  private setRadioSetup(status: RadioSetupStatus): void {
    if (this.disposed || this.radioSetup === status) return;
    this.radioSetup = status;
    this.emit('change', undefined);
  }

  /**
   * Brings the radio to the hunt profile (PartyService.applyProfile: the account's club with a
   * saved party at its slot, role CLIENT, position settings, sharing while checked in), writing
   * only what differs. A radio still on a hidden club's channel moves to the party's own channels
   * first (PartyService.reprovision).
   */
  private async ensureProfile(hidden: readonly ChannelSet[]): Promise<ChannelOutcome> {
    try {
      await this.restored;
      await this.client.settled();
      if (this.disposed) return 'already';
      if (hidden.some((set) => radioHasChannelSet(this.client, set))) {
        await this.party.reprovision();
        return 'removed';
      }
      if (this.party.radioMatchesProfile()) return 'already';
      await this.party.applyProfile();
      return 'applied';
    } catch (error) {
      const code =
        error instanceof PartyError || error instanceof ChannelApplyError ? error.code : undefined;
      return code === 'region-unset' ? 'region-unset' : 'failed';
    }
  }

  dispose(): void {
    this.disposed = true;
    this.offReady();
    this.offPartyLeft();
    // First, so what the services stop below is kept as it was, for the next ones.
    this.safety.dispose();
    this.location.dispose();
    this.zonePresence?.dispose();
    this.checkIns.dispose();
    this.party.dispose();
    this.overdue.stop();
    this.receipts.stop();
    this.help.dispose();
    this.helpInbox.dispose();
    this.delivery.dispose();
    this.heard.dispose();
    this.board.dispose();
    this.standList?.dispose();
  }
}
