/**
 * Club authorization: the one place that decides who may do what. It enforces the
 * same rules as the former Postgres RLS policies (supabase/, PR #5):
 *
 * - Members, including guests whose pass hasn't expired, read their own club.
 * - Admins update the club, manage properties, stands, zones, invites and the roster, and read
 *   and write the club secret (radio key). Nobody adds someone else to a roster: people join by
 *   redeeming an invite (an admin changes only the role and guest pass of those already on it).
 * - Members edit only their own profile fields and may leave (the club's only admin can't while
 *   anyone else is on it: a data rule, members.ts); only a member's own app reports its app level.
 * - Subscriptions: admins read; only the service writes. Stripe events, plans,
 *   map-pack writes and club create are service-only. Admins delete their club.
 * - Harvests: the hunter's own always; the rest of the club only while shared;
 *   admins may remove shared ones (moderation).
 * - The service (trusted Lambdas) passes every rule, like Postgres' service_role.
 * - Anonymous callers may only list active plans.
 * - Operators (the product owner, from an allow-list of Cognito subs: operators.ts) read the
 *   operator views (the site's contact messages) and grant complimentary club plans to pilot
 *   clubs (compPlans.ts). Club admins are not operators (they may never grant one, even to their
 *   own club), and operators get no other club rights from it.
 * - Only the service (the metrics Lambda) writes the metrics snapshots; operators read them.
 * - Anyone signed in may delete their own account, never another's (account.ts; whether a club
 *   still needs them as its admin is a data rule there).
 *
 * Keep-one-admin and seat limits are data rules enforced by conditional writes in
 * the repository, not here; so is the freeze while a club's features are off
 * (repository/openPlan.ts: invites, roster additions and place edits).
 */
import { isActiveMembership, type ClubApiError, type Member } from '@huntclub/shared';
import type { Actor } from './actor';
import { ClubDataError } from './errors';
import type { OperatorSubs } from './operators';

/** The caller plus their membership of the club in question (if any). */
export interface Access {
  readonly actor: Actor;
  /** The caller's membership item for this club, active or not. */
  readonly membership: Member | undefined;
  readonly now: Date;
}

export { isActiveMembership };

const activeMember = (a: Access) =>
  a.membership !== undefined && isActiveMembership(a.membership, a.now);
const activeAdmin = (a: Access) => activeMember(a) && a.membership?.role === 'admin';
/** The caller is this active member (their own profile, harvest, …). */
const isSelf = (a: Access, userId: string) => activeMember(a) && a.membership?.userId === userId;

type Rule<R> = (access: Access, resource: R) => boolean;
const never = (_access: Access) => false;

/** Owner-of-a-harvest style resources. */
interface Owned {
  readonly userId: string;
}
interface SharedOwned extends Owned {
  readonly shared: boolean;
}

/** Every user-facing rule. The service bypasses all of them. */
export const POLICIES = {
  readClub: activeMember,
  updateClub: activeAdmin,
  /** The club's location policy (Exact location or Zone only). */
  setLocationPolicy: activeAdmin,
  createClub: never,
  /** Delete club (whether its plan still bills is a data rule: clubs.ts deleteClub). */
  deleteClub: activeAdmin,

  readClubSecret: activeAdmin,
  writeClubSecret: activeAdmin,

  readRoster: activeMember,
  /**
   * Put someone on the roster directly: the service only (test and operator seeding). People join
   * by redeeming an invite themselves; an admin could otherwise make anyone an admin of a club
   * they never chose (security audit 2026-12-13).
   */
  addMember: never,
  /** Role and guest-pass expiry. */
  setMemberAccess: activeAdmin,
  editMemberProfile: ((a, target: Owned) =>
    activeAdmin(a) || isSelf(a, target.userId)) as Rule<Owned>,
  removeMember: ((a, target: Owned) => activeAdmin(a) || isSelf(a, target.userId)) as Rule<Owned>,
  /** What the member's app can do (Member.appLevel): only their own app says, never an admin. */
  reportAppLevel: ((a, target: Owned) => isSelf(a, target.userId)) as Rule<Owned>,

  manageInvites: activeAdmin,

  /** Properties, zones and stands (members need them offline for the map and check-in). */
  readPlaces: activeMember,
  /** Look up a street address through the club API (the web's geocode route, to the Census). */
  searchAddress: activeMember,
  /** Frozen with club features (club_inactive): repository/openPlan.ts. */
  writePlaces: activeAdmin,

  readMapPacks: activeMember,
  /** Ask the map-pack Lambda to build a pack of one of the club's properties. */
  requestMapPack: activeAdmin,
  writeMapPacks: never,

  readSubscription: activeAdmin,
  /** Whether club features are open (no billing details beyond status and dates). */
  readEntitlement: activeMember,
  /** Start a Stripe Checkout for the club. */
  manageBilling: activeAdmin,
  /** Subscriptions, Stripe events and plans. */
  writeBilling: never,
  readStripeEvents: never,
  /** The metrics snapshots and the club facts behind them (repository/metrics.ts). */
  writeMetrics: never,

  readHarvest: ((a, h: SharedOwned) =>
    isSelf(a, h.userId) || (h.shared && activeMember(a))) as Rule<SharedOwned>,
  /** Log or edit: only as yourself, while a member. */
  writeOwnHarvest: ((a, h: Owned) => isSelf(a, h.userId)) as Rule<Owned>,
  deleteHarvest: ((a, h: SharedOwned) =>
    isSelf(a, h.userId) || (h.shared && activeAdmin(a))) as Rule<SharedOwned>,

  /** Delete account: only the account itself (not a club role; any membership, or none). */
  deleteAccount: ((a, target: Owned) =>
    a.actor.kind === 'user' && a.actor.userId === target.userId) as Rule<Owned>,
} satisfies Record<string, Rule<never>>;

export type Policy = keyof typeof POLICIES;
type ResourceOf<P extends Policy> = Parameters<(typeof POLICIES)[P]>[1];
/** Policies about the club as a whole (no resource argument). */
export type ResourcelessPolicy = {
  [P in Policy]: ResourceOf<P> extends undefined ? P : never;
}[Policy];

/** True if the access passes the policy (service always does; anonymous never). */
export function can<P extends Policy>(
  access: Access,
  policy: P,
  ...resource: ResourceOf<P> extends undefined ? [] : [ResourceOf<P>]
): boolean {
  if (access.actor.kind === 'service') return true;
  if (access.actor.kind === 'anonymous') return false;
  const rule = POLICIES[policy] as Rule<unknown>;
  return rule(access, resource[0]);
}

/** Policies about the caller's own account, not a club: no club membership is asked about. */
const ACCOUNT_POLICIES: ReadonlySet<Policy> = new Set<Policy>(['deleteAccount']);

/**
 * True when `policy` lets in some of a club's members, so a caller who is not one is refused for
 * that: not for the service's own policies (`never`) or the caller's account.
 */
const asksMembership = (policy: Policy) =>
  POLICIES[policy] !== never && !ACCOUNT_POLICIES.has(policy);

/**
 * Why `access` was refused `policy`: not signed in (not_authenticated); not, or no longer, an
 * active member of the club (no_club_access: clients drop that club); else forbidden (a member
 * refused an admin's rule, or anyone a rule that is the service's or another account's).
 */
function refusal(access: Access, policy: Policy): ClubApiError {
  if (access.actor.kind === 'anonymous') return 'not_authenticated';
  if (asksMembership(policy) && !activeMember(access)) return 'no_club_access';
  return 'forbidden';
}

/** Like `can`, but throws why not (refusal): not_authenticated, no_club_access or forbidden. */
export function authorize<P extends Policy>(
  access: Access,
  policy: P,
  ...resource: ResourceOf<P> extends undefined ? [] : [ResourceOf<P>]
): void {
  if (can(access, policy, ...resource)) return;
  throw new ClubDataError(refusal(access, policy));
}

/** The signed-in user's id, or not_authenticated (service and anonymous have none). */
export function requireUser(actor: Actor): string {
  if (actor.kind !== 'user') throw new ClubDataError('not_authenticated');
  return actor.userId;
}

/** What isOperator reads of a verified Cognito token: its subject. */
export interface OperatorClaims {
  readonly sub: string;
}

/**
 * True when the verified token's `sub` is on the operator allow-list (operators.ts). No claims,
 * an empty sub, or no list (missing or empty parameter): false.
 */
export async function isOperator(
  claims: OperatorClaims | undefined,
  operators: OperatorSubs,
): Promise<boolean> {
  if (!claims?.sub) return false;
  return (await operators()).has(claims.sub);
}

/**
 * The operator views and grants: the service passes; anyone else must be an operator (else
 * forbidden).
 */
export async function authorizeOperator(actor: Actor, operators: OperatorSubs): Promise<void> {
  if (actor.kind === 'service') return;
  const userId = requireUser(actor);
  if (!(await isOperator({ sub: userId }, operators))) throw new ClubDataError('forbidden');
}

/**
 * An internal or test club, left out of product metrics: its subscription is Stripe test mode
 * (`livemode` false), or an operator created it. A club synced before livemode was kept, with a
 * creator who is not an operator, counts as real.
 */
export function isInternalClub(
  club: { readonly createdBy?: string | undefined },
  subscription: { readonly livemode?: boolean | undefined } | null | undefined,
  operatorSubs: ReadonlySet<string>,
): boolean {
  if (subscription?.livemode === false) return true;
  return club.createdBy !== undefined && operatorSubs.has(club.createdBy);
}
