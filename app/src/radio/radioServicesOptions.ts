import {
  CORE_CONFIG,
  type CoreConfig,
  type CoreContext,
  type MeshIdRenumbering,
  type PartyStore,
  type SafetyStore,
  type SunApi,
} from '@huntclub/core';
import type { ChannelSet, PhonePosition } from '@huntclub/mesh';
import type { LocationPolicy } from '@huntclub/shared';

import type { ClubProperty, ClubStand, ClubZone } from '../checkin/placement';
import type { Audience } from '../domain/audience';
import type { MapNames } from '../map/meshMapData';
import type { AwayState } from '../notifications/away';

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
  /**
   * On screen or away (the app: appAway). While away, `phoneFix` is called only while our own Ask
   * for a Hand is open and the radio has no fresh fix, and with no background location permission
   * it then gets at best the phone's last known fix (PositionFixes.mayReadPhone). Default: on
   * screen.
   */
  away?: AwayState;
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

/** The club and hidden channels the options start from (RadioServices.setClub changes them). */
export const clubUpdateOf = ({ club, hiddenClubChannels }: ClubUpdate): ClubUpdate => ({
  ...(club ? { club } : {}),
  ...(hiddenClubChannels ? { hiddenClubChannels } : {}),
});

/** What a club reload brings (RadioServices.setClub). */
export type ClubUpdate = Pick<RadioServicesOptions, 'club' | 'hiddenClubChannels'>;

export const DEFAULT_SERVICES_OPTIONS: RadioServicesOptions = {
  audience: 'party',
  graceMinutes: CORE_CONFIG.overdue.graceMinutes,
};
