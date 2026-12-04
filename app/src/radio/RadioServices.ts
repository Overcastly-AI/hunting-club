import {
  CLUB_PARTY_CHANNEL,
  CORE_CONFIG,
  CheckInBoard,
  CheckInController,
  DeliveryTracker,
  HarvestSharer,
  HelpRequester,
  MemoryPartyStore,
  OverdueMonitor,
  PartyService,
  ReceiptService,
  type CoreConfig,
  type CoreContext,
  type MeshIdRenumbering,
  type OpenCheckIn,
  type PartyStore,
  type SunApi,
  radioHasChannelSet,
} from '@huntclub/core';
import type { ChannelSet, MeshClient } from '@huntclub/mesh';

import type { BoardRadio } from '../board/BoardRadio';
import type { ChatRadio } from '../chat/ChatRadio';
import type { CheckInRadio } from '../checkin/CheckInRadio';
import type { ClubArea, ClubStand } from '../checkin/placement';
import type { Audience } from '../domain/audience';
import type { HarvestRadio } from '../harvest/HarvestRadio';
import { nodePosition, type MapNames, type MapRadio } from '../map/meshMapData';
import type { SafetyRadio } from '../safety/SafetyRadio';
import { PRIMARY_CHANNEL } from './RadioController';

/**
 * The club this phone hunts with, from the club layer (app/src/club): stands and
 * areas with mesh ids, the admin's overdue grace time, and the club channels.
 */
export type RadioClub = {
  clubId: string;
  graceMinutes: number;
  stands: readonly ClubStand[];
  areas: readonly ClubArea[];
  /** From the Club QR code; put on the radio when its primary channel isn't the club's. */
  channelSet?: ChannelSet;
  /**
   * Places the club sync just gave another mesh id (club/edits.ts Renumbered): a check-in
   * there is announced again under the new id. Only on the load right after that sync.
   */
  renumbered?: MeshIdRenumbering;
};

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
  names?: MapNames;
  /** Test hooks: receipt policy and help retry schedule overrides. */
  receipts?: Partial<CoreConfig['receipts']>;
  helpSchedule?: Partial<CoreConfig['help']>;
  partyConfig?: Partial<CoreConfig['party']>;
  /** Sunrise and sunset for the overdue alert (default: calculated on the phone). */
  sun?: SunApi;
  /** Where the free party is kept (the app: SQLite). Default: in memory. */
  partyStore?: PartyStore;
  /**
   * Our check-in still open in the services these replace on the same radio link (the club
   * reloaded): kept, not sent again, unless its place was renumbered.
   */
  resumeCheckIn?: OpenCheckIn | null;
};

export const DEFAULT_SERVICES_OPTIONS: RadioServicesOptions = {
  audience: 'party',
  graceMinutes: CORE_CONFIG.overdue.graceMinutes,
};

/**
 * Every core service for one radio link, created once in one place and
 * disposed when the link goes. The screens read them through the context
 * values below (CheckInRadio, SafetyRadio, ChatRadio, HarvestRadio, BoardRadio).
 */
export class RadioServices {
  readonly checkIns: CheckInController;
  readonly board: CheckInBoard;
  readonly help: HelpRequester;
  readonly overdue: OverdueMonitor;
  readonly receipts: ReceiptService;
  readonly delivery: DeliveryTracker;
  readonly sharer: HarvestSharer;
  readonly party: PartyService;

  readonly mapRadio: MapRadio;
  readonly checkInRadio: CheckInRadio;
  readonly safetyRadio: SafetyRadio;
  readonly chatRadio: ChatRadio;
  readonly harvestRadio: HarvestRadio;
  readonly boardRadio: BoardRadio;

  constructor(
    readonly client: MeshClient,
    readonly options: RadioServicesOptions = DEFAULT_SERVICES_OPTIONS,
  ) {
    const {
      names,
      receipts,
      helpSchedule,
      partyConfig,
      sun,
      partyStore,
      club: clubInfo,
      hiddenClubChannels,
      resumeCheckIn,
      ...rest
    } = options;
    const { audience: partyAudience, graceMinutes: partyGrace, ...context } = rest;
    const ctx: CoreContext = { ...context, client };
    const club = clubInfo !== undefined;
    const audience: Audience = club ? 'club' : partyAudience;
    const graceMinutes = clubInfo?.graceMinutes ?? partyGrace;

    this.checkIns = new CheckInController(ctx, { clubModes: club, resume: resumeCheckIn ?? null });
    if (clubInfo?.renumbered) this.checkIns.renumber(clubInfo.renumbered);
    this.board = new CheckInBoard(ctx);
    this.receipts = new ReceiptService(ctx, receipts).start();
    this.delivery = new DeliveryTracker(client);
    this.sharer = new HarvestSharer(ctx);
    this.party = new PartyService(ctx, {
      store: partyStore ?? new MemoryPartyStore(),
      ...(partyConfig ? { config: partyConfig } : {}),
      // Inside a club, a party is a secondary channel next to the club's (no cap).
      ...(clubInfo?.channelSet ? { clubChannelSet: clubInfo.channelSet } : {}),
    });
    const restored = this.party.restore();
    this.help = new HelpRequester(ctx, {
      getLocation: () => {
        const mine = client.nodes.get(client.myNodeNum);
        const at = mine ? nodePosition(mine) : undefined;
        return at ? { lat: at.lat, lon: at.lon } : undefined;
      },
      checkIns: this.checkIns,
      ...(helpSchedule ? { schedule: helpSchedule } : {}),
    });
    this.overdue = new OverdueMonitor(ctx, {
      checkIns: this.checkIns,
      board: this.board,
      config: { graceMinutes },
      ...(sun ? { sun } : {}),
    }).start();

    const withNames = names ? { names } : {};
    // The primary channel is the party's, or the club's in a club; a party inside a
    // club is the secondary CLUB_PARTY_CHANNEL.
    const channelOf = (group: Audience) =>
      club && group === 'party' ? CLUB_PARTY_CHANNEL : PRIMARY_CHANNEL;
    const segmentOfChannel = (channel: number): Audience =>
      club && channel !== CLUB_PARTY_CHANNEL ? 'club' : 'party';
    this.mapRadio = { client, board: this.board, ...(clubInfo ? { stands: clubInfo.stands } : {}) };
    this.checkInRadio = {
      checkIns: this.checkIns,
      audience,
      graceMinutes,
      ...(clubInfo ? { club: { stands: clubInfo.stands, areas: clubInfo.areas } } : {}),
    };
    this.safetyRadio = {
      client,
      help: this.help,
      overdue: this.overdue,
      board: this.board,
      audience,
      ...withNames,
    };
    this.chatRadio = {
      client,
      delivery: this.delivery,
      board: this.board,
      audience,
      ...withNames,
      groupSize: () => {
        // A free party: the others in it (a radio refused as over capacity was
        // heard, but is never a member).
        const party = this.party.current;
        if (!club && party) return party.size - 1;
        // Otherwise everyone else our radio knows on the channel.
        return [...client.nodes.keys()].filter((n) => n !== client.myNodeNum).length;
      },
      channelOf,
      segmentOfChannel,
    };
    this.harvestRadio = { sharer: this.sharer, audience, channelOf };
    this.boardRadio = {
      ...this.mapRadio,
      graceMinutes,
      stands: clubInfo?.stands ?? [],
      ...withNames,
    };
    // The account's own club replaces whatever the radio had; with none, a hidden club's
    // channel is taken off so only the party's is used.
    if (clubInfo?.channelSet) this.clubChannel = this.ensureChannel(clubInfo.channelSet, restored);
    else if (hiddenClubChannels?.length) {
      this.clubChannel = this.dropHiddenChannels(hiddenClubChannels, restored);
    }
  }

  /**
   * Settles once the radio's club channel is right (or failed: the radio keeps its old
   * channels): the account's club put on ('applied'), or a hidden club's taken off ('removed').
   */
  readonly clubChannel: Promise<'already' | 'applied' | 'removed' | 'failed'> =
    Promise.resolve('already');

  /**
   * Puts the club channels on the radio, with a saved party's channel at its slot in the
   * same write (PartyService.reprovision), unless the radio already holds both.
   */
  private async ensureChannel(
    channelSet: ChannelSet,
    restored: Promise<unknown>,
  ): Promise<'already' | 'applied' | 'failed'> {
    try {
      await restored;
      await this.client.waitUntilReady();
      if (radioHasChannelSet(this.client, channelSet) && this.party.radioHasParty()) {
        return 'already';
      }
      await this.party.reprovision();
      return 'applied';
    } catch {
      return 'failed';
    }
  }

  /** Moves a radio still on a hidden club's channel to the party's own channels. */
  private async dropHiddenChannels(
    hidden: readonly ChannelSet[],
    restored: Promise<unknown>,
  ): Promise<'already' | 'removed' | 'failed'> {
    try {
      await restored;
      await this.client.waitUntilReady();
      if (!hidden.some((set) => radioHasChannelSet(this.client, set))) return 'already';
      await this.party.reprovision();
      return 'removed';
    } catch {
      return 'failed';
    }
  }

  dispose(): void {
    this.party.dispose();
    this.overdue.stop();
    this.receipts.stop();
    this.help.dispose();
    this.delivery.dispose();
    this.board.dispose();
  }
}
