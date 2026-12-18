import {
  checkoutSourceOf,
  ClubApiRequestError,
  isMyClub,
  type ClubApiClient,
  type ClubSession,
  type MemberProfileUpdate,
} from '@huntclub/shared';
import { keepForClub } from '../components/queryCache';
import { isOffline } from '../components/useAsync';
import { ClubChoice } from './clubChoice';
import { keepingReads } from './clubReads';
import { readClubChoice } from './clubChoiceStore';
import { NoClubAccessError, type ClubApi } from './types';

/**
 * The admin pages' view of the shared club API client: "my club" is the club chosen in the club
 * switcher (selectClub), kept on this device (clubChoiceStore), while the account is still in it;
 * else the first club the signed-in person administers, else their first club (GET /me/clubs).
 * Every call is about that club. The choice is keyed to the signed-in account (the session's
 * Cognito sub), so after a sign-out another account never inherits it; forgetUser() drops it on
 * sign-out. A no_club_access refusal, Leave club and Delete club drop the choice and fall back to
 * the account's other clubs (NoClubAccessError when it has none). The club's plan and invites
 * are read only for its admins (AdminOnlyError for anyone else, with no call). What the club
 * service answers is kept a short while for the next page (keepingReads), dropped by any change,
 * a club switch and sign-out.
 */
export function adminApi(network: ClubApiClient, session?: Pick<ClubSession, 'user'>): ClubApi {
  const { client, forget } = keepingReads(network);
  const choice = new ClubChoice(client, session, forget);
  return {
    ...clubsCalls(client, choice),
    ...membershipCalls(client, choice),
    ...clubCalls(client, choice),
    ...billingAndOperatorCalls(client, choice),
  };
}

/** Which club: the account's clubs, the club switcher, a new club, Delete account. */
function clubsCalls(client: ClubApiClient, choice: ClubChoice) {
  return {
    async getClub() {
      const id = await choice.myClubId();
      return id ? choice.onClub(id, (clubId) => client.getClub(clubId)) : null;
    },
    async createClub(request) {
      const club = await client.createClub(request);
      choice.choose(await choice.currentUser(), club.id);
      return club;
    },
    async listMyClubs() {
      const userId = await choice.currentUser();
      try {
        choice.rememberMine(userId, await client.listMyClubs());
      } catch (error) {
        // No connection: the clubs listed last, so another one can still be chosen.
        const { listed } = choice;
        if (!listed || listed.userId !== userId || !isOffline(error)) throw error;
      }
      return choice.listed!.mine;
    },
    currentClubId() {
      return choice.shown ?? readClubChoice()?.clubId ?? null;
    },
    async selectClub(clubId) {
      const userId = await choice.currentUser();
      const { listed } = choice;
      // Only one of the account's own clubs: no club id from elsewhere is ever sent.
      if (!listed || listed.userId !== userId || !isMyClub(listed.mine, clubId)) {
        throw new NoClubAccessError();
      }
      // The first choice on this device: the club shown until now keeps what its pages loaded.
      if (userId && choice.shown && !readClubChoice()) keepForClub(userId, choice.shown);
      choice.choose(userId, clubId);
    },
    forgetUser: () => choice.forget(),
    async deleteMyAccount() {
      await client.deleteMyAccount();
      choice.forget();
    },
  } satisfies Partial<ClubApi>;
}

/** Who the person is in the club: their name, a member's name and access, Leave and Delete club. */
function membershipCalls(client: ClubApiClient, choice: ClubChoice) {
  const renameMember = async (userId: string, patch: MemberProfileUpdate) =>
    choice.remember(await choice.changeClub((id) => client.updateMemberProfile(id, userId, patch)));
  return {
    async updateMyProfile(patch) {
      const userId = await choice.currentUser();
      // Only reachable signed in; without a session there is no one to rename.
      if (!userId) throw new ClubApiRequestError('forbidden', 403);
      return renameMember(userId, patch);
    },
    updateMemberProfile: (userId, patch) => renameMember(userId, patch),
    setMemberAccess: async (userId, access) =>
      choice.remember(await choice.changeClub((id) => client.setMemberAccess(id, userId, access))),
    async leaveClub() {
      const userId = await choice.currentUser();
      // Only reachable signed in; without a session there is no one to take off the roster.
      if (!userId) throw new ClubApiRequestError('forbidden', 403);
      await choice.changeClub((id) => client.removeMember(id, userId));
      choice.forget(); // the next page looks the account's clubs up again
    },
    async deleteClub() {
      await choice.changeClub((id) => client.deleteClub(id));
      choice.forget();
    },
    async getMyMembership() {
      const id = await choice.myClubId();
      if (!id) return null;
      // Known from the club lookup, except just after createClub: then one fresh lookup.
      if (!choice.memberships.has(id))
        choice.rememberMine(await choice.currentUser(), await client.listMyClubs());
      return choice.memberships.get(id) ?? null;
    },
  } satisfies Partial<ClubApi>;
}

/** What the club holds: its details, properties, members, invites, key, stands, zones, harvests. */
function clubCalls(client: ClubApiClient, choice: ClubChoice) {
  return {
    updateClub: (patch) => choice.changeClub((id) => client.updateClub(id, patch)),
    listProperties: () => choice.withClub((id) => client.listProperties(id)),
    createProperty: (property) => choice.changeClub((id) => client.createProperty(id, property)),
    updateProperty: (propertyId, patch) =>
      choice.changeClub((id) => client.updateProperty(id, propertyId, patch)),
    deleteProperty: (propertyId) =>
      choice.changeClub((id) => client.deleteProperty(id, propertyId)),
    listMembers: () => choice.withClub((id) => client.listMembers(id)),
    removeMember: (userId) => choice.changeClub((id) => client.removeMember(id, userId)),
    createInvite: (request) => choice.changeClub((id) => client.createInvite(id, request)),
    revokeInvite: (inviteId) => choice.changeClub((id) => client.revokeInvite(id, inviteId)),
    async getClubChannelSet() {
      // The key never leaves this function except inside the invite link; never log it.
      const [secret, { clubChannelSet }] = await Promise.all([
        choice.withClub((id) => client.getClubSecret(id)),
        import('@huntclub/mesh'), // the protobuf codec loads only when an invite is made
      ]);
      return clubChannelSet(secret.channelKey);
    },
    async resetClubKey() {
      // The key is made here and goes only to the club API; never log it.
      const { defaultRandom, newClubChannelKey } = await import('@huntclub/mesh');
      await choice.changeClub((id) =>
        client.resetClubKey(id, { channelKey: newClubChannelKey(defaultRandom) }),
      );
    },
    listInvites: () => choice.adminRead((id) => client.listInvites(id)),
    searchAddress: (address) => choice.withClub((id) => client.geocodeAddress(id, address)),
    ...placeCalls(client, choice),
  } satisfies Partial<ClubApi>;
}

/** The club's stands, zones, harvests and map packs. */
function placeCalls(client: ClubApiClient, choice: ClubChoice) {
  return {
    listStands: () => choice.withClub((id) => client.listStands(id)),
    listZones: () => choice.withClub((id) => client.listZones(id)),
    createStand: (stand) => choice.changeClub((id) => client.createStand(id, stand)),
    updateStand: (standId, patch) =>
      choice.changeClub((id) => client.updateStand(id, standId, patch)),
    deleteStand: (standId) => choice.changeClub((id) => client.deleteStand(id, standId)),
    createZone: (zone) => choice.changeClub((id) => client.createZone(id, zone)),
    updateZone: (zoneId, patch) => choice.changeClub((id) => client.updateZone(id, zoneId, patch)),
    deleteZone: (zoneId) => choice.changeClub((id) => client.deleteZone(id, zoneId)),
    listHarvests: () => choice.withClub((id) => client.listHarvests(id)),
    listMapPacks: () => choice.withClub((id) => client.listMapPacks(id)),
    requestMapPack: (propertyId, basemap) =>
      choice.changeClub((id) => client.requestMapPack(id, { propertyId, basemap })),
  } satisfies Partial<ClubApi>;
}

/** Billing for the club, and the operator's calls (not about a club: an operator may run none). */
function billingAndOperatorCalls(client: ClubApiClient, choice: ClubChoice) {
  return {
    listPlans: async () => (await client.listPlans()).filter((plan) => plan.active),
    // Tagged with where the admin was opened from (its link's `src`), for checkout_started.
    startCheckout: async (planId, interval) => {
      const source = checkoutSourceOf(window.location.href);
      return (
        await choice.changeClub((id) => client.startCheckout(id, { planId, interval, source }))
      ).url;
    },
    getSubscription: async () =>
      (await choice.adminRead((id) => client.getSubscription(id))).subscription,
    // An API from before the field always gave the trial.
    getTrialAvailable: async () =>
      (await choice.adminRead((id) => client.getSubscription(id))).trialAvailable ?? true,
    getCheckoutStartedAt: async () =>
      (await choice.adminRead((id) => client.getSubscription(id))).checkoutStartedAt,
    openBillingPortal: async () =>
      (await choice.changeClub((id) => client.openBillingPortal(id))).url,
    isOperator: async () => (await client.getOperatorStatus()).operator,
    listContactMessages: (cursor) => client.listContactMessages(cursor),
    getSiteVisits: (days) => client.getSiteVisits(days),
    listCompPlans: async () => (await client.listCompPlans()).plans,
    grantCompPlan: (request) => client.grantCompPlan(request),
  } satisfies Partial<ClubApi>;
}
