import type {
  ChannelHeard,
  CheckInBoard,
  CheckInController,
  DeliveryTracker,
  HarvestSharer,
  HelpInbox,
  HelpRequester,
  LocationPrivacy,
  LocationShare,
  OverdueMonitor,
  PartyService,
  ReceiptService,
  SafetyKeeper,
  StandListWatch,
  ZonePresenceSender,
  Placement,
  ZoneWhere,
} from '@huntclub/core';
import {
  Emitter,
  sameChannelSet,
  type ChannelSet,
  type LatLon,
  type MeshClient,
} from '@huntclub/mesh';

import type { BoardRadio } from '../board/BoardRadio';
import type { ChatRadio } from '../chat/ChatRadio';
import type { CheckInRadio } from '../checkin/CheckInRadio';
import { placementWhere, zoneWhereAt } from '../checkin/placement';
import type { Audience } from '../domain/audience';
import type { HarvestRadio } from '../harvest/HarvestRadio';
import type { MapNames, MapRadio } from '../map/meshMapData';
import type { SafetyRadio } from '../safety/SafetyRadio';
import { createCoreServices } from './coreServices';
import { PositionFixes } from './positionFixes';
import {
  DEFAULT_SERVICES_OPTIONS,
  clubLinkKey,
  clubUpdateOf,
  type ClubUpdate,
  type RadioServicesOptions,
} from './radioServicesOptions';
import { RadioProfileSetup, type ChannelOutcome, type RadioSetupStatus } from './radioSetup';
import { clubAwareNames, clubViews, linkViews } from './radioViews';

const sameChannelSets = (a: readonly ChannelSet[] = [], b: readonly ChannelSet[] = []) =>
  a.length === b.length && a.every((set, i) => sameChannelSet(set, b[i]));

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
  /** Free party or club (the club link's: clubLinkKey). */
  readonly audience: Audience;
  /**
   * Member, stand and zone names for every mesh view (map, board, chat cards, safety alerts):
   * the club's stands and zones as they are now (setClub), so another hunter's check-in reads
   * "Creek Stand", never "Club stand", once this phone has the club's list.
   */
  readonly names: MapNames;
  /** Our radio's and the phone's fixes, and the freshest kept (where a check-in is). */
  private readonly fixes: PositionFixes;
  /** Puts the hunt radio profile on the radio (RadioProfileSetup). */
  private readonly setup: RadioProfileSetup;
  /** The saved party put back (PartyService.restore): channel changes wait for it. */
  private readonly restored: Promise<unknown>;
  private disposed = false;
  private readonly offPartyLeft: () => void;

  constructor(
    readonly client: MeshClient,
    readonly options: RadioServicesOptions = DEFAULT_SERVICES_OPTIONS,
  ) {
    super();
    this.audience = options.club !== undefined ? 'club' : options.audience;
    this.current = clubUpdateOf(options);
    const checkedIn = () => this.checkIns.current !== null;
    const helpOpen = () => this.privacy.helpOpen;
    this.fixes = new PositionFixes(client, options, () => this.disposed, { checkedIn, helpOpen });
    ({
      privacy: this.privacy,
      checkIns: this.checkIns,
      zonePresence: this.zonePresence,
      board: this.board,
      receipts: this.receipts,
      delivery: this.delivery,
      heard: this.heard,
      sharer: this.sharer,
      party: this.party,
      restored: this.restored,
      location: this.location,
      help: this.help,
      helpInbox: this.helpInbox,
      standList: this.standList,
      overdue: this.overdue,
      safety: this.safety,
      offPartyLeft: this.offPartyLeft,
    } = this.startCoreServices());
    this.names = clubAwareNames(options.names, () => this.current.club);
    this.buildClubViews();
    ({
      safetyRadio: this.safetyRadio,
      chatRadio: this.chatRadio,
      harvestRadio: this.harvestRadio,
    } = linkViews(this, options, () => this.current.club));
    this.setup = this.startSetup();
  }

  /**
   * Settles once the radio carries the hunt radio profile (or failed: the radio keeps its old
   * settings): the account's club put on, a hidden club's taken off, role, position settings
   * and sharing. Checked again at every connect and after setClub(), one after another.
   */
  get clubChannel(): Promise<ChannelOutcome> {
    return this.setup.clubChannel;
  }

  /** The last outcome of clubChannel, for the Club tab's radio status. */
  get radioSetup(): RadioSetupStatus {
    return this.setup.status;
  }

  /** The Club tab's "Try again": checks and writes the radio profile now. */
  retryRadioSetup(): Promise<ChannelOutcome> {
    return this.setup.retry();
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
      this.setup.settle();
    }
    this.buildClubViews();
    this.emit('change', undefined);
    return true;
  }

  /** Where our check-in is on the club's ground (a zone-only CheckIn says only this). */
  private zoneOf(placement: Placement): ZoneWhere | undefined {
    const club = this.current.club;
    if (!club) return undefined;
    return placementWhere({ ...club, properties: club.properties ?? [] }, placement, this.here());
  }

  /** Where we are now (PositionFixes.here): where our check-in's zone and a harvest's pin are. */
  here(): LatLon | undefined {
    return this.fixes.here();
  }

  /**
   * Where we are for our own sunset ("Still out?") when the check-in has no pin and the radio is
   * not linked: the freshest fix we have, else our stand's place. Never sent.
   */
  private selfPlace(): LatLon | undefined {
    const fix = this.fixes.latestFix();
    if (fix) return fix;
    const placement = this.checkIns.current?.placement;
    const standId = placement && 'standId' in placement ? placement.standId : undefined;
    return this.current.club?.stands.find((s) => s.meshId === standId)?.position;
  }

  /** Which property and zone the freshest fix puts us in (ZonePresence), never a point sent. */
  private async locate(): Promise<ZoneWhere | undefined> {
    const club = this.current.club;
    const fix = await this.fixes.findFix();
    if (!fix || !club || this.disposed) return undefined;
    return zoneWhereAt({ properties: club.properties ?? [], zones: club.zones }, fix);
  }

  /** Every core service for this link, started in order (createCoreServices). */
  private startCoreServices() {
    return createCoreServices(this.client, this.options, {
      graceMinutes: this.graceMinutes,
      zoneOf: (placement) => this.zoneOf(placement),
      locate: () => this.locate(),
      partyOf: (packet) => this.party.partyOf(packet),
      fixes: this.fixes,
      selfPlace: () => this.selfPlace(),
    });
  }

  /** Puts the hunt radio profile on the radio now and at every connect (RadioProfileSetup). */
  private startSetup(): RadioProfileSetup {
    return new RadioProfileSetup({
      client: this.client,
      party: this.party,
      restored: this.restored,
      hidden: () => {
        const { club, hiddenClubChannels } = this.current;
        return club?.channelSet ? [] : (hiddenClubChannels ?? []);
      },
      isDisposed: () => this.disposed,
      onChange: () => this.emit('change', undefined),
    });
  }

  /** The views that carry the club's stands, zones and grace time (new objects each time). */
  private buildClubViews(): void {
    ({
      mapRadio: this.mapRadio,
      checkInRadio: this.checkInRadio,
      boardRadio: this.boardRadio,
    } = clubViews(this, this.current.club, this.graceMinutes));
  }

  dispose(): void {
    this.disposed = true;
    this.setup.dispose();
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
