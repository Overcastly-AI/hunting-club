import {
  checkoutSourceOf,
  chooseClub,
  ClubApiRequestError,
  isMyClub,
  isNoClubAccess,
  type ClubApiClient,
  type ClubSession,
  type Member,
  type MemberProfileUpdate,
  type MyClub,
} from '@huntclub/shared';
import { keepForClub } from '../components/queryCache';
import { isOffline } from '../components/useAsync';
import { readClubChoice, writeClubChoice } from './clubChoiceStore';
import { NoClubAccessError, NoClubError, type ClubApi } from './types';

const administers = (m: MyClub) => m.membership.role === 'admin';

/**
 * The admin pages' view of the shared club API client: "my club" is the club chosen in the club
 * switcher (selectClub), kept on this device (clubChoiceStore), while the account is still in it;
 * else the first club the signed-in person administers, else their first club (GET /me/clubs).
 * Every call is about that club. The choice is keyed to the signed-in account (the session's
 * Cognito sub), so after a sign-out another account never inherits it; forgetUser() drops it on
 * sign-out. A 403 on the club, Leave club and Delete club drop the choice and fall back to the
 * account's other clubs (NoClubAccessError after a 403 when it has none).
 */
export function adminApi(client: ClubApiClient, session?: Pick<ClubSession, 'user'>): ClubApi {
  const currentUser = async () => (await session?.user())?.userId;
  let lookup: { userId: string | undefined; clubId: Promise<string | null> } | undefined;
  /** The club every call is about, once known. */
  let shown: string | null = null;
  // The signed-in person's membership per club, as GET /me/clubs (or their own update) gave it.
  const memberships = new Map<string, Member>();
  /** The account's clubs as GET /me/clubs last listed them (the switcher's list offline). */
  let listed: { userId: string | undefined; mine: readonly MyClub[] } | undefined;
  const rememberMine = (userId: string | undefined, mine: readonly MyClub[]) => {
    listed = { userId, mine };
    for (const m of mine) memberships.set(m.club.id, m.membership);
  };
  /** Works with `clubId` from now on, and keeps the choice on this device. */
  const choose = (userId: string | undefined, clubId: string) => {
    writeClubChoice({ userId, clubId });
    shown = clubId;
    lookup = { userId, clubId: Promise.resolve(clubId) };
  };
  const forget = () => {
    writeClubChoice(null);
    shown = null;
    lookup = undefined;
    listed = undefined;
    memberships.clear();
  };
  const myClubId = async (): Promise<string | null> => {
    const userId = await currentUser();
    if (!lookup || lookup.userId !== userId) {
      const clubId: Promise<string | null> = client.listMyClubs().then(
        (mine) => {
          rememberMine(userId, mine);
          const stored = readClubChoice();
          const choice = chooseClub(mine, userId, stored, administers);
          // A choice made on this device stays kept; one no longer this account's goes. The
          // account's first club is not written down, so the pages' cache keys (queryKey) stay
          // the same until someone switches.
          if (stored && (stored.userId !== userId || stored.clubId !== choice?.clubId))
            writeClubChoice(null);
          shown = choice?.clubId ?? null;
          return shown;
        },
        (error: unknown) => {
          if (lookup?.clubId === clubId) lookup = undefined; // try again next time (e.g. back online)
          throw error;
        },
      );
      lookup = { userId, clubId };
    }
    return lookup.clubId;
  };
  /**
   * Runs `call` on the chosen club. On a 403 the choice is dropped; a read (`retry`) then runs
   * again on the account's own club, if it has one. A change never moves to another club.
   */
  const onClub = async <T>(
    id: string,
    call: (clubId: string) => Promise<T>,
    retry = true,
  ): Promise<T> => {
    try {
      return await call(id);
    } catch (error) {
      if (!isNoClubAccess(error)) throw error;
      forget();
      const next = retry ? await myClubId() : null;
      if (!next || next === id) {
        forget();
        throw new NoClubAccessError();
      }
      return call(next);
    }
  };
  const withClub = async <T>(call: (clubId: string) => Promise<T>, retry = true): Promise<T> => {
    const id = await myClubId();
    if (!id) throw new NoClubError();
    return onClub(id, call, retry);
  };
  /** A change (property, stand, zone, invite, map pack, Checkout, billing portal): never retried on another club. */
  const changeClub = <T>(call: (clubId: string) => Promise<T>) => withClub(call, false);
  /** A member as the club service saved them: kept when it is the signed-in person (the account menu). */
  const remember = async (member: Member) => {
    if (member.userId === (await currentUser())) memberships.set(member.clubId, member);
    return member;
  };
  const renameMember = async (userId: string, patch: MemberProfileUpdate) =>
    remember(await changeClub((id) => client.updateMemberProfile(id, userId, patch)));

  return {
    async getClub() {
      const id = await myClubId();
      return id ? onClub(id, (clubId) => client.getClub(clubId)) : null;
    },
    async createClub(request) {
      const club = await client.createClub(request);
      choose(await currentUser(), club.id);
      return club;
    },
    async listMyClubs() {
      const userId = await currentUser();
      try {
        rememberMine(userId, await client.listMyClubs());
      } catch (error) {
        // No connection: the clubs listed last, so another one can still be chosen.
        if (!listed || listed.userId !== userId || !isOffline(error)) throw error;
      }
      return listed!.mine;
    },
    currentClubId() {
      return shown ?? readClubChoice()?.clubId ?? null;
    },
    async selectClub(clubId) {
      const userId = await currentUser();
      // Only one of the account's own clubs: no club id from elsewhere is ever sent.
      if (!listed || listed.userId !== userId || !isMyClub(listed.mine, clubId)) {
        throw new NoClubAccessError();
      }
      // The first choice on this device: the club shown until now keeps what its pages loaded.
      if (userId && shown && !readClubChoice()) keepForClub(userId, shown);
      choose(userId, clubId);
    },
    forgetUser: forget,
    async deleteMyAccount() {
      await client.deleteMyAccount();
      forget();
    },
    updateClub: (patch) => changeClub((id) => client.updateClub(id, patch)),
    listProperties: () => withClub((id) => client.listProperties(id)),
    createProperty: (property) => changeClub((id) => client.createProperty(id, property)),
    updateProperty: (propertyId, patch) =>
      changeClub((id) => client.updateProperty(id, propertyId, patch)),
    deleteProperty: (propertyId) => changeClub((id) => client.deleteProperty(id, propertyId)),
    listMembers: () => withClub((id) => client.listMembers(id)),
    async updateMyProfile(patch) {
      const userId = await currentUser();
      // Only reachable signed in; without a session there is no one to rename.
      if (!userId) throw new ClubApiRequestError('forbidden', 403);
      return renameMember(userId, patch);
    },
    updateMemberProfile: (userId, patch) => renameMember(userId, patch),
    setMemberAccess: async (userId, access) =>
      remember(await changeClub((id) => client.setMemberAccess(id, userId, access))),
    removeMember: (userId) => changeClub((id) => client.removeMember(id, userId)),
    async leaveClub() {
      const userId = await currentUser();
      // Only reachable signed in; without a session there is no one to take off the roster.
      if (!userId) throw new ClubApiRequestError('forbidden', 403);
      await changeClub((id) => client.removeMember(id, userId));
      forget(); // the next page looks the account's clubs up again
    },
    async deleteClub() {
      await changeClub((id) => client.deleteClub(id));
      forget();
    },
    async getMyMembership() {
      const id = await myClubId();
      if (!id) return null;
      // Known from the club lookup, except just after createClub: then one fresh lookup.
      if (!memberships.has(id)) rememberMine(await currentUser(), await client.listMyClubs());
      return memberships.get(id) ?? null;
    },
    createInvite: (request) => changeClub((id) => client.createInvite(id, request)),
    revokeInvite: (inviteId) => changeClub((id) => client.revokeInvite(id, inviteId)),
    async getClubChannelSet() {
      // The key never leaves this function except inside the invite link; never log it.
      const [secret, { clubChannelSet }] = await Promise.all([
        withClub((id) => client.getClubSecret(id)),
        import('@huntclub/mesh'), // the protobuf codec loads only when an invite is made
      ]);
      return clubChannelSet(secret.channelKey);
    },
    async resetClubKey() {
      // The key is made here and goes only to the club API; never log it.
      const { defaultRandom, newClubChannelKey } = await import('@huntclub/mesh');
      await changeClub((id) =>
        client.resetClubKey(id, { channelKey: newClubChannelKey(defaultRandom) }),
      );
    },
    listInvites: () => withClub((id) => client.listInvites(id)),
    searchAddress: (address) => withClub((id) => client.geocodeAddress(id, address)),
    listStands: () => withClub((id) => client.listStands(id)),
    listZones: () => withClub((id) => client.listZones(id)),
    createStand: (stand) => changeClub((id) => client.createStand(id, stand)),
    updateStand: (standId, patch) => changeClub((id) => client.updateStand(id, standId, patch)),
    deleteStand: (standId) => changeClub((id) => client.deleteStand(id, standId)),
    createZone: (zone) => changeClub((id) => client.createZone(id, zone)),
    updateZone: (zoneId, patch) => changeClub((id) => client.updateZone(id, zoneId, patch)),
    deleteZone: (zoneId) => changeClub((id) => client.deleteZone(id, zoneId)),
    listHarvests: () => withClub((id) => client.listHarvests(id)),
    listMapPacks: () => withClub((id) => client.listMapPacks(id)),
    requestMapPack: (propertyId, basemap) =>
      changeClub((id) => client.requestMapPack(id, { propertyId, basemap })),
    listPlans: async () => (await client.listPlans()).filter((plan) => plan.active),
    // Tagged with where the admin was opened from (its link's `src`), for checkout_started.
    startCheckout: async (planId, interval) => {
      const source = checkoutSourceOf(window.location.href);
      return (await changeClub((id) => client.startCheckout(id, { planId, interval, source }))).url;
    },
    getSubscription: async () => (await withClub((id) => client.getSubscription(id))).subscription,
    // An API from before the field always gave the trial.
    getTrialAvailable: async () =>
      (await withClub((id) => client.getSubscription(id))).trialAvailable ?? true,
    openBillingPortal: async () => (await changeClub((id) => client.openBillingPortal(id))).url,
    // Not about a club: an operator may run none.
    isOperator: async () => (await client.getOperatorStatus()).operator,
    listContactMessages: (cursor) => client.listContactMessages(cursor),
    getSiteVisits: (days) => client.getSiteVisits(days),
    listCompPlans: async () => (await client.listCompPlans()).plans,
    grantCompPlan: (request) => client.grantCompPlan(request),
  };
}
