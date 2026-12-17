import {
  CLUB_PARTY_CHANNEL,
  type ChannelHeard,
  type CheckInBoard,
  type CheckInController,
  type HarvestSharer,
  type HelpInbox,
  type HelpRequester,
  type OverdueMonitor,
  type PartyService,
} from '@huntclub/core';
import type { LatLon, MeshClient } from '@huntclub/mesh';

import type { BoardRadio } from '../board/BoardRadio';
import type { ChatRadio } from '../chat/ChatRadio';
import type { CheckInRadio } from '../checkin/CheckInRadio';
import { clubPlaceNames } from '../checkin/placement';
import type { Audience } from '../domain/audience';
import type { HarvestRadio } from '../harvest/HarvestRadio';
import { memberIdentity, type MapNames, type MapRadio } from '../map/meshMapData';
import type { SafetyRadio } from '../safety/SafetyRadio';
import { PRIMARY_CHANNEL } from './radioLink';
import type { RadioClub, RadioServicesOptions } from './radioServicesOptions';

/** The core services RadioServices' views read (one radio link's). */
type ViewServices = {
  client: MeshClient;
  checkIns: CheckInController;
  board: CheckInBoard;
  help: HelpRequester;
  helpInbox: HelpInbox;
  overdue: OverdueMonitor;
  delivery: ChatRadio['delivery'];
  heard: ChannelHeard;
  sharer: HarvestSharer;
  party: PartyService;
  audience: Audience;
  names: MapNames;
  /** Where we are now (RadioServices.here). */
  here: () => LatLon | undefined;
};

/**
 * Member, stand and zone names for every mesh view: the names this phone knows (`names`, checked
 * first), then the club's stands and zones as they are now (`club()`).
 */
export function clubAwareNames(
  names: RadioServicesOptions['names'],
  club: () => RadioClub | undefined,
): MapNames {
  const place = () => clubPlaceNames(club());
  return {
    ...names,
    stand: (id) => names?.stand?.(id) ?? place().stand?.(id),
    zone: (id) => names?.zone?.(id) ?? place().zone?.(id),
    property: (id) => names?.property?.(id) ?? place().property?.(id),
    get propertyCount() {
      return names?.propertyCount ?? place().propertyCount;
    },
  };
}

/** The views that carry the club's stands, zones and grace time (new objects each time). */
export function clubViews(
  s: ViewServices,
  club: RadioClub | undefined,
  graceMinutes: number,
): { mapRadio: MapRadio; checkInRadio: CheckInRadio; boardRadio: BoardRadio } {
  const mapRadio: MapRadio = {
    client: s.client,
    board: s.board,
    helpInbox: s.helpInbox,
    ...(club ? { stands: club.stands, zones: club.zones } : {}),
  };
  const checkInRadio: CheckInRadio = {
    checkIns: s.checkIns,
    audience: s.audience,
    graceMinutes,
    ...(club
      ? {
          club: {
            stands: club.stands,
            zones: club.zones,
            board: s.board,
            nameOf: (node: number) =>
              memberIdentity(s.client.nodes.get(node), node, s.names).displayName,
            me: () => s.client.myNodeNum,
          },
          sharing: s.checkIns,
        }
      : {}),
  };
  const boardRadio: BoardRadio = {
    ...mapRadio,
    graceMinutes,
    stands: club?.stands ?? [],
    names: s.names,
  };
  return { mapRadio, checkInRadio, boardRadio };
}

/**
 * The views fixed for the services' life (the audience follows the club link): in a club when
 * `options` has one, with its `random` for the core context; `club()` the club as it is now.
 */
export function linkViews(
  s: ViewServices,
  { club: clubLink, random }: Pick<RadioServicesOptions, 'club' | 'random'>,
  club: () => RadioClub | undefined,
): { safetyRadio: SafetyRadio; chatRadio: ChatRadio; harvestRadio: HarvestRadio } {
  const { client, audience, names } = s;
  const inClub = clubLink !== undefined;
  // The primary channel is the party's, or the club's in a club; a party inside a
  // club is the secondary CLUB_PARTY_CHANNEL.
  const channelOf = (group: Audience) =>
    inClub && group === 'party' ? CLUB_PARTY_CHANNEL : PRIMARY_CHANNEL;
  const segmentOfChannel = (channel: number): Audience =>
    inClub && channel !== CLUB_PARTY_CHANNEL ? 'club' : 'party';
  const { help, helpInbox, overdue, board } = s;
  const safetyRadio = { client, help, helpInbox, overdue, board, audience, names };
  const chatRadio: ChatRadio = {
    client,
    delivery: s.delivery,
    board,
    audience,
    names,
    groupSize: (segment) => {
      // The party segment of a party (free, or inside a club): the others in it now (a radio
      // refused as over capacity was heard, but is never a member; one gone quiet no longer
      // counts: PartyView.size).
      const party = s.party.current;
      if (segment === 'party' && party) return party.size - 1;
      // Otherwise the radios heard on its channel lately (never the whole node DB).
      return s.heard.count(channelOf(segment));
    },
    channelOf,
    segmentOfChannel,
    ...(random ? { random } : {}),
  };
  const harvestRadio: HarvestRadio = {
    sharer: s.sharer,
    audience,
    channelOf,
    names,
    here: () => s.here(),
    zones: () => club()?.zones ?? [],
  };
  return { safetyRadio, chatRadio, harvestRadio };
}
