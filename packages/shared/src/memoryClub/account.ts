// The in-memory club service's calls about the signed-in account rather than one club: its
// clubs, Create club (held to the club limit), invites redeemed, account deletion, operators.
import { ClubApiRequestError } from '../api/apiClient';
import { type ClubCreateRequest, ClubCreateRequestSchema } from '../api/api';
import { clubHoldsAdmin } from '../accountDeletion';
import { atClubLimit } from '../club/clubChoice';
import { planKeepsClub } from '../club/clubLeaving';
import { CLUBS_PER_USER_MAX } from '../limits';
import { isCompPlan, isEntitledStatus } from '../enums';
import {
  CompPlanGrantSchema,
  compPaidThrough,
  compPlanRefusal,
  compSubscription,
  OPERATOR_PAGING,
  SITE_VISITS_REPORT,
} from '../operator';
import { clubView } from './club';
import { type AnsweredCalls, type ClubContext, myMembership, stamp } from './context';
import { type MemoryClubData, newClubData } from './data';
import { siteVisitsReport } from './operatorSamples';

/** The account's view of every club the service keeps: `data` first, then its other clubs. */
export interface AccountContext {
  data: MemoryClubData;
  /** Each club's context (who is signed in, how entitlements are signed). */
  clubs: () => ClubContext[];
  contextOf: (club: MemoryClubData) => ClubContext;
}

/** Create club in `club` (one not made yet): the signed-in account is its admin. */
function createdIn(context: ClubContext, request: ClubCreateRequest) {
  const { club, admin: profile } = ClubCreateRequestSchema.parse(request);
  const now = stamp();
  const id = crypto.randomUUID();
  const made = { id, ...club, createdBy: context.userId, createdAt: now, updatedAt: now };
  const membership = { clubId: id, userId: context.userId, role: 'admin' as const, ...profile };
  Object.assign(context.data, {
    club: made,
    members: [{ ...membership, createdAt: now, updatedAt: now }],
    properties: [],
    subscription: null,
  });
  return made;
}

/** Delete account: refused while it holds a club up (clubHoldsAdmin), else off every roster. */
function deleteAccount(account: AccountContext): undefined {
  const mine = account
    .clubs()
    .filter((c) => c.data.club && !c.data.awaitingInvite && myMembership(c));
  const held = mine.flatMap((context) => {
    const { data, userId } = context;
    const others = data.members.filter((m) => m.userId !== userId);
    const otherAdmins = others.filter((m) => m.role === 'admin').length;
    const livePlan = planKeepsClub(data.subscription);
    const holds = clubHoldsAdmin({ otherAdmins, livePlan, othersStay: others.length > 0 });
    return myMembership(context)?.role === 'admin' && holds
      ? [{ id: data.club!.id, name: data.club!.name, livePlan }]
      : [];
  });
  if (held.length > 0) throw new ClubApiRequestError('sole_admin', 409, 'sole_admin', held);
  for (const { data, userId } of mine) {
    data.members = data.members.filter((m) => m.userId !== userId);
    if (data.members.length === 0) data.club = null;
  }
  return undefined;
}

export function accountCalls(
  account: AccountContext,
): AnsweredCalls<'listPlans' | 'listMyClubs' | 'deleteMyAccount' | 'createClub' | 'redeemInvite'> {
  const { data } = account;
  const own = account.contextOf(data);
  return {
    listPlans: () => data.plans,
    listMyClubs: () =>
      account.clubs().flatMap((context) => {
        const listed = context.data.club && !context.data.awaitingInvite;
        const membership = listed ? myMembership(context) : undefined;
        return membership ? [{ club: clubView(context), membership }] : [];
      }),
    deleteMyAccount: () => deleteAccount(account),
    // Create club: in place while the account has none here, else beside its others, up to
    // CLUBS_PER_USER_MAX of its own (club_limit).
    createClub(request) {
      if (!data.club) return createdIn(own, request);
      const made = account.clubs().flatMap((c) => (c.data.club ? [c.data.club] : []));
      if (atClubLimit(made, own.userId)) {
        const words = `one account can create up to ${CLUBS_PER_USER_MAX} clubs`;
        throw new ClubApiRequestError('club_limit', 409, words);
      }
      const added = newClubData(data.plans);
      const club = createdIn(account.contextOf(added), request);
      data.otherClubs = [...(data.otherClubs ?? []), added];
      return club;
    },
    redeemInvite(request) {
      if (data.redeemRefusal) throw new ClubApiRequestError(data.redeemRefusal, 403);
      const member = myMembership(own);
      if (!member) throw new ClubApiRequestError('forbidden', 403);
      delete data.awaitingInvite;
      const { token: _token, ...profile } = request;
      return { ...member, ...profile };
    },
  };
}

/** Operators only, as the club API's /operator routes answer anyone else (403). */
function operatorOnly(data: MemoryClubData) {
  if (!data.operator) throw new ClubApiRequestError('forbidden', 403);
}

export function operatorCalls({
  data,
}: AccountContext): AnsweredCalls<'getOperatorStatus' | 'listContactMessages' | 'getSiteVisits'> {
  return {
    getOperatorStatus: () => ({ operator: data.operator === true }),
    // As the route: operators only, newest first, a page at a time (the cursor: where the next starts).
    listContactMessages(cursor) {
      operatorOnly(data);
      const newest = [...(data.contactMessages ?? [])].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt),
      );
      const from = cursor === undefined ? 0 : Number(cursor);
      const next = from + OPERATOR_PAGING.pageSize;
      return {
        messages: newest.slice(from, next),
        ...(next < newest.length ? { next: String(next) } : {}),
      };
    },
    // As the route: operators only; the last `days` days of the stored report, or none counted.
    getSiteVisits(days = SITE_VISITS_REPORT.defaultDays) {
      operatorOnly(data);
      const report = data.siteVisits ?? siteVisitsReport(new Date(), days, () => []);
      const kept = report.days.slice(-days);
      return { ...report, from: kept[0]!.day, days: kept };
    },
  };
}

/** A club's complimentary plan as the Operator area lists it, while it has not ended. */
function openCompPlan({ club, subscription: sub }: MemoryClubData) {
  return club && sub && isCompPlan(sub) && isEntitledStatus(sub.status) && sub.paidThrough
    ? [{ clubId: club.id, clubName: club.name, paidThrough: sub.paidThrough }]
    : [];
}

/** Complimentary plans (product order item 9), over every club the service keeps. */
export function compPlanCalls({
  data,
  clubs,
}: AccountContext): AnsweredCalls<'listCompPlans' | 'grantCompPlan'> {
  return {
    // As the route: operators only; the clubs on one still open, soonest end first.
    listCompPlans() {
      operatorOnly(data);
      const plans = clubs().flatMap((c) => openCompPlan(c.data));
      return { plans: plans.sort((a, b) => a.paidThrough.localeCompare(b.paidThrough)) };
    },
    // As the route: operators only, the shared grant rules, any club the service keeps.
    grantCompPlan(request) {
      operatorOnly(data);
      const { clubId, until } = CompPlanGrantSchema.parse(request);
      const club = clubs().find((c) => c.data.club?.id === clubId)?.data;
      if (!club?.club) throw new ClubApiRequestError('not_found', 404);
      const paidThrough = compPaidThrough(until);
      const refusal = compPlanRefusal(club.subscription, paidThrough, Date.now());
      if (refusal) {
        const status = refusal.code === 'conflict' ? 409 : 400;
        throw new ClubApiRequestError(refusal.code, status, refusal.message);
      }
      const now = stamp();
      const createdAt = club.subscription?.createdAt ?? now;
      // As the service: the Stripe customer stays, for the club's old invoices and its next Checkout.
      const customer = club.subscription?.stripeCustomerId;
      club.subscription = {
        ...compSubscription(clubId, paidThrough, createdAt, now),
        ...(customer ? { stripeCustomerId: customer } : {}),
      };
      return { clubId, clubName: club.club.name, paidThrough };
    },
  };
}
