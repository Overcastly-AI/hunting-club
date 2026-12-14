/**
 * The club state's shape (ClubState), what the provider needs (ClubServices) and the outcomes of
 * its calls to the club service. ClubProvider.tsx re-exports these for the screens.
 */
import {
  MINUTE_MS,
  type ClubApiClient,
  type ClubCreateRequest,
  type ClubDetails,
  type ClubEndRefusal,
  type ClubSession,
  type LocationPolicy,
  type MemberAccessUpdate,
  type MemberJoin,
  type PropertyFields,
  type SoleAdminClub,
} from '@huntclub/shared';
import type { ChannelSet, RandomSource } from '@huntclub/mesh';

import type { MyProfile } from '../db/appState';
import type { SharedPlace } from '../harvest/clubUpload';
import type { LocalHarvest } from '../harvest/harvests';
import type { AwayState } from '../notifications/away';
import type { RadioClub } from '../radio/radioServicesOptions';
import type { SecureStorage } from '../storage/secure';
import type { StandFields, ZoneFields } from './edits';
import type { MapPackSync } from './mapPacks';
import type { LocalMember } from './members';
import type { RefusedEdit } from './refusals';
import type { ClubPlan, LocalClub } from './store';
import type { ClubCodeCheck, InviteRefusal } from './sync';

export type ClubServices = {
  session: ClubSession;
  api: ClubApiClient | undefined;
  /** Where club radio keys (the Club QR link, an admin's keys) are kept: secure storage. */
  secrets: SecureStorage;
  /**
   * Downloads the club's map packs after a sync, in the background (absent in tests that don't
   * need them).
   */
  mapPacks?: MapPackSync;
  /** Whether the app is on screen: coming back syncs (CLUB_SYNC_ON_RETURN_GAP_MS). */
  away?: AwayState;
  /** Secure random bytes for a new club key (Reset club key); expo-crypto unless given. */
  random?: RandomSource;
  /** Keys whose signed entitlements open club features; the app's own (entitlementTrust) unless given. */
  entitlementKeys?: readonly string[];
};

/**
 * Coming back to the app syncs the club (so another phone's stand or zone edit shows), at most
 * this often: the field has poor signal and a battery to save.
 */
export const CLUB_SYNC_ON_RETURN_GAP_MS = 5 * MINUTE_MS;

export type ClubState = {
  /**
   * The clubs to list: the signed-in account's own (and invites waiting). Clubs another
   * account synced on this phone stay saved, hidden until that account signs back in.
   */
  clubs: LocalClub[];
  signedIn: boolean;
  /** The hunter's own name and initials from onboarding (prefills joining a club). */
  myProfile: MyProfile | null;
  /** False until the club API is deployed and configured. */
  cloudAvailable: boolean;
  session: ClubSession;
  /**
   * The club the radio hunts with, by id: the one joined last or picked on the Club tab
   * (chooseRadioClub) if listed for the signed-in account, else the first listed; or null.
   */
  radioClub: RadioClub | null;
  /** Puts this club on the radio (Club tab, with more than one club). Works offline. */
  chooseRadioClub: (clubId: string) => Promise<void>;
  /**
   * The club the Club tab shows (the club switcher, job A19): the one chosen there while listed,
   * else the club the radio hunts with, else the first; null with none. A club left or deleted
   * falls back the same way.
   */
  currentClub: LocalClub | null;
  /**
   * Club switcher: shows this club on the Club tab, kept on this phone. Works offline, and never
   * touches the radio (Hunt with this club does, the existing way).
   */
  showClub: (clubId: string) => Promise<void>;
  /**
   * Create another club (signed in, needs signal): the club service makes it with this account as
   * its admin; then it is the club shown, a sync brings it to the phone, and the radio stays with
   * its club. Refused in the form's words (no signal, the club limit, try again).
   */
  createClub: (request: ClubCreateRequest) => Promise<CreateClubOutcome>;
  /** Channels of a club hidden from the signed-in account: never put on the radio. */
  hiddenClubChannels: readonly ChannelSet[];
  /**
   * Clubs on this phone whose invite the club refused at the last sync (expired, used up, the
   * club's plan is off, the club is full), by club id: what the hunter needs to do next.
   */
  inviteRefusals: Readonly<Record<string, InviteRefusal>>;
  /**
   * Saves a club from a Club QR code / invite link (offline) and returns its id at once; then
   * syncs in the background if possible (a refused invite shows in inviteRefusals).
   */
  join: (url: string, profile: MemberJoin) => Promise<string>;
  /** Reads a Club QR code against the clubs saved here before joining (checkClubCode). */
  checkCode: (url: string) => Promise<ClubCodeCheck>;
  /**
   * Redeems pending invites, adds the account's clubs not on this phone yet and refreshes
   * every club. Needs sign-in and internet.
   */
  sync: () => Promise<{ failed: number }>;
  /** Re-reads clubs and sign-in state (after signing in or out). */
  reload: () => Promise<void>;
  /** The club's properties, zones and stands as the map editor draws them (club admins). */
  loadPlan: (clubId: string) => Promise<ClubPlan>;
  /** The club's roster as last synced (the Members list; works offline). */
  loadMembers: (clubId: string) => Promise<LocalMember[]>;
  /**
   * A club admin's map edits (edits.ts): saved on this phone, done once saved (never waiting on
   * signal), then sent in the background when signed in and online; otherwise they wait for the
   * next sync. One the club refuses shows in refusedEdits.
   */
  saveProperty: (
    clubId: string,
    property: { propertyId?: string | undefined; fields: PropertyFields },
  ) => Promise<void>;
  saveStand: (
    clubId: string,
    stand: { standId?: string | undefined; fields: StandFields },
  ) => Promise<void>;
  /**
   * A club admin's Edit club: the club's name, radio region and overdue grace, saved on the
   * phone at once and sent in the background (offline, at the next sync), as a map edit is.
   */
  saveClubDetails: (clubId: string, fields: ClubDetails) => Promise<void>;
  saveZone: (
    clubId: string,
    zone: { zoneId?: string | undefined; fields: ZoneFields },
  ) => Promise<void>;
  /**
   * Deletes a property, a stand or a zone: gone from the phone at once (its map, check-in),
   * then sent in the background.
   */
  deleteProperty: (clubId: string, propertyId: string) => Promise<void>;
  deleteStand: (clubId: string, standId: string) => Promise<void>;
  deleteZone: (clubId: string, zoneId: string) => Promise<void>;
  /**
   * Queued map edits the club API refused (refusals.ts): discarded, each shown until dismissed.
   * Only this account's clubs.
   */
  refusedEdits: readonly RefusedEdit[];
  dismissRefusedEdit: (key: string) => Promise<void>;
  /**
   * When this phone's map edits last reached each club (ms), by club id: the radio says so to
   * the club (StandListSync), so the other phones sync.
   */
  mapSentAt: Readonly<Record<string, number>>;
  /**
   * The radio heard that the club's map changed on another phone: syncs, and if that can't be
   * done now (no signal, signed out), the map is behind (useClubMapBehind) until a sync is.
   */
  mapChangedElsewhere: () => Promise<void>;
  /** Show my exact location for this club (Zone only): the hunter's own choice, on this phone. */
  setShowExact: (clubId: string, on: boolean) => Promise<void>;
  /**
   * A club admin picks the club's location policy (needs signal). Says why when the club refused
   * (Zone only waits for members' apps), or that it could not reach the club.
   */
  setLocationPolicy: (clubId: string, policy: LocationPolicy) => Promise<PolicyOutcome>;
  /** The radio heard the club's policy (StandListVersion): Zone only applies at once. */
  locationPolicyHeard: (policy: LocationPolicy) => Promise<void>;
  /**
   * A club admin resets the club's radio key (needs signal): a new key made on this phone goes to
   * the club, then a sync brings it back to this phone's radio. Every older Club QR code stops
   * working. Never logs the key.
   */
  resetClubKey: (clubId: string) => Promise<ResetKeyOutcome>;
  /**
   * The hunter shared a harvest with the club over the radio: when signed in, in the club the
   * radio hunts with and its plan on, it goes to the club API too (harvest/clubUpload.ts), queued
   * on the phone and sent in the background (offline, at the next sync). Returns whether it was
   * queued; never for a free hunter (signed out), so never a call to the club API.
   */
  uploadHarvest(harvest: LocalHarvest, place: SharedPlace): Promise<boolean>;
  /**
   * A club admin's member actions (needs signal): a member's role and guest pass, their name, or
   * taking them off the roster. Says why when the club refused (the club keeps one admin) or that
   * it could not reach the club; a saved change syncs, so the roster here follows.
   */
  setMemberAccess: (
    clubId: string,
    userId: string,
    access: MemberAccessUpdate,
  ) => Promise<ClubCallOutcome>;
  renameMember: (clubId: string, userId: string, profile: MemberJoin) => Promise<ClubCallOutcome>;
  removeMember: (clubId: string, userId: string) => Promise<ClubCallOutcome>;
  /**
   * Delete account (needs signal): the club service deletes the signed-in account (DELETE /me).
   * Then this phone ends the account's clubs as a sync does when taken off a roster
   * (markClubLeft), forgets the radio keys the account had as an admin, and signs out. Refused
   * while the account is the only admin of a club that still needs one (the clubs to sort out).
   */
  deleteAccount: () => Promise<DeleteAccountOutcome>;
  /**
   * Leave club (needs signal): the club service takes the signed-in account off the club's roster.
   * Then this phone ends the club as a sync does when taken off a roster (markClubLeft): its radio
   * link stays, free. Refused for the club's only admin (leaveClubBlock).
   */
  leaveClub: (clubId: string) => Promise<ClubEndOutcome>;
  /**
   * Delete club (admins, needs signal): the club service deletes the club. Then this phone ends it
   * as Leave club does and forgets the admin's radio key for it. Refused while its plan bills.
   */
  deleteClub: (clubId: string) => Promise<ClubEndOutcome>;
};

/** The club was made (its id), or why not, in the create form's words (createClubProblem). */
export type CreateClubOutcome =
  { status: 'created'; clubId: string } | { status: 'problem'; words: string };

/** Left or deleted; refused by a rule (clubEndRefusal); no signal; or another failure. */
export type ClubEndOutcome =
  | { status: 'done' }
  | { status: 'refused'; refusal: ClubEndRefusal }
  | { status: 'offline' }
  | { status: 'failed' };

/** The account is deleted; refused (sole_admin, with the clubs); no signal; or another failure. */
export type DeleteAccountOutcome =
  | { status: 'deleted' }
  | { status: 'refused'; clubs: readonly SoleAdminClub[] }
  | { status: 'offline' }
  | { status: 'failed' };

/** The club took the new key, or could not be reached or refused it (say so, try again). */
export type ResetKeyOutcome = 'reset' | 'failed';

/** The club took a change that needs signal, refused it (with the club's reason), or could not be reached. */
export type ClubCallOutcome =
  { status: 'saved' } | { status: 'refused'; reason: string } | { status: 'offline' };

/** The club took the new policy, refused it (with the club's reason), or could not be reached. */
export type PolicyOutcome = ClubCallOutcome;
