/**
 * Club state for the whole app: the clubs saved on this phone, the signed-in
 * session, and sync. Provides the cached entitlement to club-only screens.
 * Nothing here runs for a free user until they join a club or tap Sign in.
 */
import {
  MINUTE_MS,
  ClubApiRequestError,
  hasClubFeatures,
  clubsForAccount,
  type ClubApiClient,
  type ClubDetails,
  type ClubSession,
  type LocationPolicy,
  type MemberAccessUpdate,
  type MemberJoin,
  memberActionProblem,
  type PropertyFields,
  type SoleAdminClub,
  type ClubEndRefusal,
  clubEndRefusal,
  type ClubCreateRequest,
  createClubProblem,
  NO_CONNECTION,
} from '@huntclub/shared';
import { newClubChannelKey, type ChannelSet, type RandomSource } from '@huntclub/mesh';
import {
  type ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { MyProfile } from '../db/appState';
import { queueHarvestUpload, type SharedPlace } from '../harvest/clubUpload';
import type { LocalHarvest } from '../harvest/harvests';
import { harvestsChanged } from '../harvest/useHarvests';
import type { SqlDatabase } from '../db/types';
import { appAway, type AwayState } from '../notifications/away';
import { useProfile } from '../profile/ProfileProvider';
import { clubCopy } from './copy';
import { ClubEntitlementContext, entitlementOf } from './entitlement';
import type { RadioClub } from '../radio/RadioServices';
import { randomBytes } from '../radio/random';
import type { SecureStorage } from '../storage/secure';
import {
  EDITS_NOT_SENT,
  queueClubDetails,
  queueZone,
  queueZoneDelete,
  queueProperty,
  queuePropertyDelete,
  queueStand,
  queueStandDelete,
  reapplyQueuedEdits,
  sendQueuedEdits,
  type SentEdits,
  type ZoneFields,
  type Renumbered,
  type StandFields,
} from './edits';
import {
  type ClubGround,
  type ClubPlan,
  type ClubRadio,
  type LocalClub,
  loadClubGround,
  loadClubPlan,
  loadClubRadio,
  loadClubs,
  loadCurrentClubId,
  loadRadioClubId,
  currentClubOf,
  markClubLeft,
  saveCurrentClubId,
  saveHeardClubPolicy,
  saveRadioClubId,
  saveShowExact,
  updateAdminClubKeys,
} from './store';
import {
  type LocalClubMapPack,
  type MapPackSync,
  loadClubMapPacks,
  tidyClubMapPacks,
} from './mapPacks';
import { type LocalMember, loadClubMembers } from './members';
import { sendQueuedName } from './nameSync';
import { singleFlight } from './singleFlight';
import { dismissRefusedEdit, loadRefusedEdits, type RefusedEdit } from './refusals';
import { type InviteRefusal, joinClubFromLink, syncAllClubs, syncMapPacks } from './sync';
import { useAppDatabase } from '../db/useAppDatabase';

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

const ClubContext = createContext<ClubState | null>(null);

const NO_CLUB_RADIO: ClubRadio = { club: null, hiddenClubChannels: [] };

/** Club map packs on this phone; empty outside ClubProvider (free users) and before the first sync. */
const ClubMapPacksContext = createContext<readonly LocalClubMapPack[]>([]);

export function useClubMapPacks(): readonly LocalClubMapPack[] {
  return useContext(ClubMapPacksContext);
}

/**
 * The club's properties and zones on this phone, for the Map tab (every member, read only):
 * the club the radio hunts with (radioClub), as last synced or edited here. Null outside ClubProvider (free
 * users) and with no club.
 */
export const ClubGroundContext = createContext<ClubGround | null>(null);

export function useClubGround(): ClubGround | null {
  return useContext(ClubGroundContext);
}

/**
 * The property picked to look at (a tap on its name on the map, or Show on map on the Club tab):
 * Fit fits it alone. Null: all of them. Kept while the app runs, never saved.
 */
export type PropertySelection = {
  propertyId: string | null;
  selectProperty: (propertyId: string | null) => void;
};

const NO_SELECTION: PropertySelection = { propertyId: null, selectProperty: () => undefined };

export const PropertySelectionContext = createContext<PropertySelection>(NO_SELECTION);

export function usePropertySelection(): PropertySelection {
  return useContext(PropertySelectionContext);
}

/**
 * The club's map changed on another phone (heard over the radio) and this phone hasn't synced
 * it yet: its stands and zones are behind. False outside ClubProvider (free users).
 */
const ClubMapBehindContext = createContext(false);

export function useClubMapBehind(): boolean {
  return useContext(ClubMapBehindContext);
}

/** The club state, or null outside ClubProvider (screens that also run for free parties). */
export function useClubOrNull(): ClubState | null {
  return useContext(ClubContext);
}

export function useClub(): ClubState {
  const state = useContext(ClubContext);
  if (!state) throw new Error('useClub must be used inside ClubProvider');
  return state;
}

export function ClubProvider({
  services,
  children,
  now = Date.now,
}: {
  services: ClubServices;
  children: ReactNode;
  now?: () => number;
}) {
  const db = useAppDatabase();
  return (
    <ClubStateProvider db={db} services={services} now={now}>
      {children}
    </ClubStateProvider>
  );
}

/** ClubProvider without the expo-sqlite context (tests pass an in-memory database). */
export function ClubStateProvider({
  db,
  services,
  children,
  now = Date.now,
}: {
  db: SqlDatabase;
  services: ClubServices;
  children: ReactNode;
  now?: () => number;
}) {
  const {
    session,
    api,
    secrets,
    mapPacks: mapPackSync,
    away = appAway,
    entitlementKeys,
  } = services;
  const [clubs, setClubs] = useState<LocalClub[]>([]);
  const [currentClubId, setCurrentClubId] = useState<string | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const savedProfile = useProfile().profile; // undefined while loading
  const myProfile: MyProfile | null = savedProfile ?? null;
  const [radio, setRadio] = useState<ClubRadio>(NO_CLUB_RADIO);
  const [mapPacks, setMapPacks] = useState<LocalClubMapPack[]>([]);
  const [ground, setGround] = useState<ClubGround | null>(null);
  const [refusedEdits, setRefusedEdits] = useState<RefusedEdit[]>([]);
  const [inviteRefusals, setInviteRefusals] = useState<Record<string, InviteRefusal>>({});
  const [mapSentAt, setMapSentAt] = useState<Record<string, number>>({});
  const [mapBehind, setMapBehind] = useState(false);
  const [selectedPropertyId, selectProperty] = useState<string | null>(null);
  /** When the last sync started (ms), and how many downloaded every club. */
  const lastSync = useRef(-Infinity);
  const downloads = useRef(0);
  /** One club sync at a time (singleFlight): never the same queued edit sent twice at once. */
  const [syncFlight] = useState(() => singleFlight<{ failed: number }>());
  /** The map-pack downloads, one at a time, never awaited by a sync. */
  const [packFlight] = useState(() => singleFlight<void>());

  /** Reads the clubs again; `renumbered` (from a sync's edits) goes to the radio once. */
  const load = useCallback(
    (renumbered: readonly Renumbered[] = []) =>
      Promise.all([
        loadClubs(db, entitlementKeys),
        session.isSignedIn(),
        session.user(),
        loadClubMapPacks(db),
        loadRefusedEdits(db),
        loadCurrentClubId(db),
      ]).then(async ([loaded, isSignedIn, user, packs, refused, chosen]) => {
        // The radio and the paid features follow the clubs listed for this account.
        const visible = clubsForAccount(loaded, isSignedIn ? user?.userId : undefined);
        const nextRadio = await loadClubRadio(db, secrets, visible, renumbered);
        // The Map tab draws the ground of the club the radio hunts with.
        const nextGround = nextRadio.club ? await loadClubGround(db, nextRadio.club.clubId) : null;
        setClubs(visible);
        setCurrentClubId(currentClubOf(visible, chosen, nextRadio.club?.clubId)?.id ?? null);
        setSignedIn(isSignedIn);
        setRadio(nextRadio);
        setGround(nextGround);
        setMapPacks(packs);
        const shown = new Set(visible.map((club) => club.id));
        setRefusedEdits(refused.filter((edit) => shown.has(edit.clubId)));
      }),
    [db, entitlementKeys, secrets, session],
  );
  const reload = useCallback(() => load(), [load]);

  const chooseRadioClub = useCallback(
    async (clubId: string) => {
      await saveRadioClubId(db, clubId);
      await reload();
    },
    [db, reload],
  );

  const showClub = useCallback(
    async (clubId: string) => {
      await saveCurrentClubId(db, clubId);
      await reload();
    },
    [db, reload],
  );

  /** Sends a renamed hunter's queued name to their clubs (signed in only; never for free users). */
  const sendName = useCallback(async () => {
    const userId = api && (await session.isSignedIn()) ? (await session.user())?.userId : undefined;
    return api && userId ? sendQueuedName(db, api, userId, now()) : { failed: 0 };
  }, [api, db, now, session]);

  /**
   * One sync: map edits waiting go first, so the download that follows has them; then every club
   * is downloaded. Only through `sync` (one at a time), so a download never lands over an edit
   * sent after it started.
   */
  const syncOnce = useCallback(async () => {
    if (!api || !(await session.isSignedIn())) return { failed: 0 };
    lastSync.current = now();
    const noteSent = ({ changed }: SentEdits) => {
      if (changed.length === 0) return;
      const sentAt = now();
      setMapSentAt((was) => ({
        ...was,
        ...Object.fromEntries(changed.map((clubId) => [clubId, sentAt])),
      }));
    };
    let edits = await sendQueuedEdits(db, api, now()).catch(() => EDITS_NOT_SENT);
    noteSent(edits);
    // A harvest the club saved or refused: its row in My harvests says so.
    if (edits.harvests > 0) harvestsChanged();
    const userId = (await session.user())?.userId;
    let synced: Awaited<ReturnType<typeof syncAllClubs>>;
    try {
      synced = await syncAllClubs(db, api, secrets, now(), userId);
    } finally {
      // Any edit still waiting stays on the map over what was downloaded, even if a club failed.
      await reapplyQueuedEdits(db, now());
    }
    // An edit the club map moved under goes once more, laid on the club map just downloaded.
    if (edits.mapChanged > 0) {
      const again = await sendQueuedEdits(db, api, now()).catch(() => EDITS_NOT_SENT);
      noteSent(again);
      edits = { ...again, renumbered: [...edits.renumbered, ...again.renumbered] };
    }
    const { failed, refused } = synced;
    if (failed.length === 0) {
      downloads.current += 1;
      setMapBehind(false);
    }
    // Said on the Club tab and the join screen, not counted as "could not reach the club".
    setInviteRefusals(Object.fromEntries(refused.map((r) => [r.clubId, r.reason])));
    // Map packs (large files) download after the sync, in the background, then show.
    if (mapPackSync && synced.synced.length > 0) {
      const clubIds = synced.synced;
      void packFlight(() =>
        syncMapPacks(db, api, mapPackSync, clubIds, now()).then(() => load()),
      ).catch(() => undefined);
    }
    // After invites are redeemed, so a newly joined club gets the latest name too.
    const name = await sendName().catch(() => ({ failed: 1 }));
    // A place this phone made offline that the club gave another mesh id: the radio announces
    // a check-in there again under it.
    await load(edits.renumbered);
    return { failed: failed.length + name.failed + edits.failed };
  }, [api, db, load, mapPackSync, now, packFlight, secrets, sendName, session]);
  /**
   * Redeems invites, sends queued edits and downloads every club. A call while a sync is on the
   * way waits for one more after it (shared by every call meanwhile), so what was saved before the
   * call is sent and downloaded.
   */
  const sync = useCallback(() => syncFlight(syncOnce), [syncFlight, syncOnce]);

  /**
   * After an edit is saved here: shown at once, then sent in the background by a sync (one at a
   * time, so after any download already on the way). Offline is normal: it waits queued.
   */
  const afterEdit = useCallback(async () => {
    await reload();
    void sync().catch(() => undefined);
  }, [reload, sync]);
  const dismissRefused = useCallback(
    async (key: string) => {
      await dismissRefusedEdit(db, key);
      await reload();
    },
    [db, reload],
  );
  const saveProperty = useCallback(
    async (
      clubId: string,
      property: { propertyId?: string | undefined; fields: PropertyFields },
    ) => {
      await queueProperty(db, clubId, property, now());
      return afterEdit();
    },
    [afterEdit, db, now],
  );
  const deleteProperty = useCallback(
    async (clubId: string, propertyId: string) => {
      await queuePropertyDelete(db, clubId, propertyId, now());
      return afterEdit();
    },
    [afterEdit, db, now],
  );
  const saveClubDetails = useCallback(
    async (clubId: string, fields: ClubDetails) => {
      await queueClubDetails(db, clubId, fields, now());
      return afterEdit();
    },
    [afterEdit, db, now],
  );
  const saveStand = useCallback(
    async (clubId: string, stand: { standId?: string | undefined; fields: StandFields }) => {
      await queueStand(db, clubId, stand, now());
      return afterEdit();
    },
    [afterEdit, db, now],
  );
  const saveZone = useCallback(
    async (clubId: string, zone: { zoneId?: string | undefined; fields: ZoneFields }) => {
      await queueZone(db, clubId, zone, now());
      return afterEdit();
    },
    [afterEdit, db, now],
  );
  const deleteStand = useCallback(
    async (clubId: string, standId: string) => {
      await queueStandDelete(db, clubId, standId, now());
      return afterEdit();
    },
    [afterEdit, db, now],
  );
  const deleteZone = useCallback(
    async (clubId: string, zoneId: string) => {
      await queueZoneDelete(db, clubId, zoneId, now());
      return afterEdit();
    },
    [afterEdit, db, now],
  );
  const mapChangedElsewhere = useCallback(async () => {
    const before = downloads.current;
    await sync().catch(() => undefined);
    // Not downloaded (no signal, signed out): it updates at the next sync that is.
    if (downloads.current === before) setMapBehind(true);
  }, [sync]);

  // Back on screen: sync, at most every CLUB_SYNC_ON_RETURN_GAP_MS (another phone's edits).
  useEffect(
    () =>
      away.onChange((isAway) => {
        if (isAway || now() - lastSync.current < CLUB_SYNC_ON_RETURN_GAP_MS) return;
        void sync().catch(() => undefined);
      }),
    [away, now, sync],
  );

  const setShowExact = useCallback(
    async (clubId: string, on: boolean) => {
      await saveShowExact(db, clubId, on);
      await reload();
    },
    [db, reload],
  );
  const setLocationPolicy = useCallback(
    async (clubId: string, policy: LocationPolicy): Promise<PolicyOutcome> => {
      if (!api) return { status: 'offline' };
      try {
        await api.updateClub(clubId, { locationPolicy: policy });
      } catch (error) {
        if (error instanceof ClubApiRequestError && error.code !== 'network') {
          // Zone only waiting for members' apps: the club says how many (never names).
          const reason = error.code === 'conflict' ? error.message : clubCopy.location.refused;
          return { status: 'refused', reason };
        }
        return { status: 'offline' };
      }
      await sync().catch(() => undefined);
      // The radio says so to the club (StandListSync), so phones with no signal follow.
      const sentAt = now();
      setMapSentAt((was) => ({ ...was, [clubId]: sentAt }));
      return { status: 'saved' };
    },
    [api, now, sync],
  );
  const random = services.random ?? randomBytes;
  const resetClubKey = useCallback(
    async (clubId: string): Promise<ResetKeyOutcome> => {
      if (!api) return 'failed';
      try {
        await api.resetClubKey(clubId, { channelKey: newClubChannelKey(random) });
      } catch {
        return 'failed';
      }
      // The admin's own radio follows the new key (sync keeps admins' keys).
      await sync().catch(() => undefined);
      return 'reset';
    },
    [api, random, sync],
  );
  /** A member action on the club service: refused in the shared words, or offline; then a sync. */
  const memberCall = useCallback(
    async (call: (client: ClubApiClient) => Promise<unknown>): Promise<ClubCallOutcome> => {
      if (!api) return { status: 'offline' };
      try {
        await call(api);
      } catch (error) {
        if (error instanceof ClubApiRequestError && error.code !== 'network')
          return { status: 'refused', reason: memberActionProblem(error) };
        return { status: 'offline' };
      }
      // The roster on this phone (and the Members screen) follows the change.
      await sync().catch(() => undefined);
      return { status: 'saved' };
    },
    [api, sync],
  );
  const setMemberAccess = useCallback(
    (clubId: string, userId: string, access: MemberAccessUpdate) =>
      memberCall((client) => client.setMemberAccess(clubId, userId, access)),
    [memberCall],
  );
  const renameMember = useCallback(
    (clubId: string, userId: string, profile: MemberJoin) =>
      memberCall((client) => client.updateMemberProfile(clubId, userId, profile)),
    [memberCall],
  );
  const removeMember = useCallback(
    (clubId: string, userId: string) => memberCall((client) => client.removeMember(clubId, userId)),
    [memberCall],
  );
  const deleteAccount = useCallback(async (): Promise<DeleteAccountOutcome> => {
    if (!api) return { status: 'offline' };
    const userId = (await session.user())?.userId;
    try {
      await api.deleteMyAccount();
    } catch (error) {
      if (!(error instanceof ClubApiRequestError) || error.code === 'network')
        return { status: 'offline' };
      return error.code === 'sole_admin'
        ? { status: 'refused', clubs: error.clubs }
        : { status: 'failed' };
    }
    // Its clubs keep only the radio links scanned from Club QR codes (free, the mesh's own).
    const ended = (await loadClubs(db))
      .filter((club) => userId !== undefined && club.memberUserId === userId)
      .map((club) => club.id);
    for (const clubId of ended) await markClubLeft(db, clubId);
    await updateAdminClubKeys(secrets, (keys) => {
      for (const clubId of ended) delete keys[clubId];
    });
    await session.signOut();
    await reload();
    return { status: 'deleted' };
  }, [api, db, reload, secrets, session]);
  /** Leave club or Delete club on the club service, then the club ended on this phone. */
  const endClub = useCallback(
    async (clubId: string, call: (client: ClubApiClient) => Promise<unknown>) => {
      if (!api) return { status: 'offline' } as const;
      try {
        await call(api);
      } catch (error) {
        if (!(error instanceof ClubApiRequestError) || error.code === 'network')
          return { status: 'offline' } as const;
        const refusal = clubEndRefusal(error);
        return refusal
          ? ({ status: 'refused', refusal } as const)
          : ({ status: 'failed' } as const);
      }
      await markClubLeft(db, clubId);
      await updateAdminClubKeys(secrets, (keys) => {
        delete keys[clubId];
      });
      await reload();
      return { status: 'done' } as const;
    },
    [api, db, reload, secrets],
  );
  const leaveClub = useCallback(
    async (clubId: string): Promise<ClubEndOutcome> => {
      const userId = (await session.user())?.userId;
      if (!userId) return { status: 'failed' };
      return endClub(clubId, (client) => client.removeMember(clubId, userId));
    },
    [endClub, session],
  );
  const deleteClub = useCallback(
    (clubId: string): Promise<ClubEndOutcome> =>
      endClub(clubId, (client) => client.deleteClub(clubId)),
    [endClub],
  );
  const radioClubId = radio.club?.clubId;
  const locationPolicyHeard = useCallback(
    async (policy: LocationPolicy) => {
      if (!radioClubId) return;
      await saveHeardClubPolicy(db, radioClubId, policy);
      await reload();
    },
    [db, radioClubId, reload],
  );

  // Paid features (the board, the Map tab's club layers, a harvest's upload) follow the club the
  // radio hunts with, as the board's stands and the map's ground do: never another club's plan.
  const radioEntitlement = useMemo(() => {
    const club = clubs.find((c) => c.id === radioClubId);
    return club ? entitlementOf(club) : null;
  }, [clubs, radioClubId]);
  const uploadHarvest = useCallback(
    async (harvest: LocalHarvest, place: SharedPlace) => {
      if (!api || !radioClubId || !hasClubFeatures(radioEntitlement, now())) return false;
      if (!(await session.isSignedIn())) return false;
      await queueHarvestUpload(db, radioClubId, harvest, place, now());
      harvestsChanged();
      void sync().catch(() => undefined);
      return true;
    },
    [api, db, now, radioClubId, radioEntitlement, session, sync],
  );

  const createClub = useCallback(
    async (request: ClubCreateRequest): Promise<CreateClubOutcome> => {
      if (!api || !(await session.isSignedIn())) return { status: 'problem', words: NO_CONNECTION };
      let clubId: string;
      try {
        clubId = (await api.createClub(request)).id;
      } catch (error) {
        return { status: 'problem', words: createClubProblem(error) };
      }
      // The radio stays with its club: never moved to a new club that lists before it.
      if (radioClubId && (await loadRadioClubId(db)) === null)
        await saveRadioClubId(db, radioClubId);
      await saveCurrentClubId(db, clubId);
      await sync().catch(() => undefined);
      return { status: 'created', clubId };
    },
    [api, db, radioClubId, session, sync],
  );

  const loadPlan = useCallback((clubId: string) => loadClubPlan(db, clubId), [db]);
  const loadMembers = useCallback((clubId: string) => loadClubMembers(db, clubId), [db]);

  const join = useCallback(
    async (url: string, profile: MemberJoin) => {
      const userId = (await session.isSignedIn()) ? (await session.user())?.userId : undefined;
      const clubId = await joinClubFromLink(db, secrets, url, profile, now(), userId);
      // A new code for a club whose invite was refused: nothing refused about this one yet.
      setInviteRefusals(({ [clubId]: _old, ...others }) => others);
      await reload();
      void sync().catch(() => undefined); // in the background; offline is fine: it syncs later
      return clubId;
    },
    [db, now, reload, secrets, session, sync],
  );

  // Once at startup, before any map pack download (the same one-at-a-time run): the club map
  // pack folder loses what the database doesn't list (a crash's .part, .old or orphan archive).
  const tidied = useRef(false);
  useEffect(() => {
    if (!mapPackSync || tidied.current) return;
    tidied.current = true;
    void packFlight(() => tidyClubMapPacks(db, mapPackSync.files)).catch(() => undefined);
  }, [db, mapPackSync, packFlight]);

  // Load once, then sync when signed in (silently: offline is normal in the field).
  useEffect(() => {
    void reload().then(() => sync().catch(() => undefined));
  }, [reload, sync]);

  // A rename (not the profile loading) goes out at once when it can; else it waits queued.
  const lastProfile = useRef(savedProfile);
  useEffect(() => {
    const previous = lastProfile.current;
    lastProfile.current = savedProfile;
    if (previous !== undefined && previous !== savedProfile) void sendName().catch(() => undefined);
  }, [savedProfile, sendName]);

  const state = useMemo<ClubState>(
    () => ({
      clubs,
      signedIn,
      myProfile,
      radioClub: radio.club,
      chooseRadioClub,
      currentClub: clubs.find((club) => club.id === currentClubId) ?? null,
      showClub,
      createClub,
      hiddenClubChannels: radio.hiddenClubChannels,
      cloudAvailable: api !== undefined,
      session,
      join,
      sync,
      reload,
      loadPlan,
      loadMembers,
      saveProperty,
      saveStand,
      saveZone,
      saveClubDetails,
      deleteProperty,
      deleteStand,
      deleteZone,
      refusedEdits,
      dismissRefusedEdit: dismissRefused,
      inviteRefusals,
      mapSentAt,
      mapChangedElsewhere,
      setShowExact,
      setLocationPolicy,
      locationPolicyHeard,
      resetClubKey,
      uploadHarvest,
      setMemberAccess,
      renameMember,
      removeMember,
      deleteAccount,
      leaveClub,
      deleteClub,
    }),
    [
      deleteAccount,
      leaveClub,
      deleteClub,
      uploadHarvest,
      setMemberAccess,
      renameMember,
      removeMember,
      setShowExact,
      setLocationPolicy,
      locationPolicyHeard,
      resetClubKey,
      api,
      chooseRadioClub,
      clubs,
      currentClubId,
      showClub,
      createClub,
      deleteZone,
      deleteProperty,
      deleteStand,
      dismissRefused,
      inviteRefusals,
      join,
      loadMembers,
      loadPlan,
      mapChangedElsewhere,
      mapSentAt,
      myProfile,
      radio,
      refusedEdits,
      reload,
      saveZone,
      saveProperty,
      saveStand,
      saveClubDetails,
      session,
      signedIn,
      sync,
    ],
  );
  // A selected property that is gone (deleted, another club on the radio) selects none.
  const selectedId =
    ground?.properties.some((p) => p.id === selectedPropertyId) === true
      ? selectedPropertyId
      : null;
  const selection = useMemo<PropertySelection>(
    () => ({ propertyId: selectedId, selectProperty }),
    [selectedId],
  );

  return (
    <ClubContext.Provider value={state}>
      <ClubEntitlementContext.Provider value={radioEntitlement}>
        <ClubMapPacksContext.Provider value={mapPacks}>
          <ClubGroundContext.Provider value={ground}>
            <PropertySelectionContext.Provider value={selection}>
              <ClubMapBehindContext.Provider value={mapBehind}>
                {children}
              </ClubMapBehindContext.Provider>
            </PropertySelectionContext.Provider>
          </ClubGroundContext.Provider>
        </ClubMapPacksContext.Provider>
      </ClubEntitlementContext.Provider>
    </ClubContext.Provider>
  );
}
