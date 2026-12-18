// The one in-memory club service (`@huntclub/shared/memoryClub`): the shared ClubApiClient over
// plain data, held to the club API's own rules through the shared schemas and rules. The app's
// and the web's tests use it through `@huntclub/shared/testing` and thin adapters of their own;
// the web admin's dev-only demo serves it. Never in a production build.
import type { ClubApiClient } from '../api/apiClient';
import { accountCalls, type AccountContext, compPlanCalls, operatorCalls } from './account';
import { billingCalls, clubCalls, secretCalls } from './club';
import { type AnsweredCalls, type ClubContext, type SignEntitlement } from './context';
import type { MemoryClubData } from './data';
import { harvestCalls, mapPackCalls } from './field';
import { inviteCalls, memberCalls } from './members';
import { propertyCalls, standCalls, zoneCalls } from './places';
import { SIGNED_IN } from './auth';

export type { MemoryClubData } from './data';
export { keptOrCounted, recordId } from './data';
export { fakeCognitoAuth, fakeIdToken, fakeTokens, SIGNED_IN, testCode } from './auth';
export {
  OTHER_CLUBS,
  otherClub,
  packFields,
  SAMPLE_COMP_DAYS,
  sampleData,
  samplePilotPlan,
  sampleUserId,
} from './sampleClub';
export { sampleContactMessages, sampleSiteVisits, siteVisitsReport } from './operatorSamples';

/** The calls about no one club: answered over the account's clubs, never routed by club id. */
type AccountCall =
  | 'listPlans'
  | 'listMyClubs'
  | 'deleteMyAccount'
  | 'createClub'
  | 'redeemInvite'
  | 'getOperatorStatus'
  | 'listContactMessages'
  | 'getSiteVisits'
  | 'listCompPlans'
  | 'grantCompPlan';

/** Every call about one club, over that club's data. */
const oneClubCalls = (
  context: ClubContext,
): AnsweredCalls<Exclude<keyof ClubApiClient, AccountCall>> => ({
  ...clubCalls(context),
  ...secretCalls(context),
  ...billingCalls(context),
  ...propertyCalls(context),
  ...standCalls(context),
  ...zoneCalls(context),
  ...memberCalls(context),
  ...inviteCalls(context),
  ...harvestCalls(context),
  ...mapPackCalls(context),
});

export interface MemoryClubApiOptions {
  /** The signed-in account (SIGNED_IN, the sample admin, by default). */
  userId?: string;
  /** How the club service signs an entitlement (as is, unsigned, by default). */
  signEntitlement?: SignEntitlement;
}

/** `calls` answering as the club API's client does: a promise of the answer, or of the refusal. */
function answering(calls: Record<string, (...args: never[]) => unknown>): ClubApiClient {
  const promised = Object.entries(calls).map(([name, call]): [string, unknown] => [
    name,
    (...args: never[]) => new Promise((resolve) => resolve(call(...args))),
  ]);
  // Every call of the client is here (the AnsweredCalls types check that), each now promised.
  return Object.fromEntries(promised) as ClubApiClient;
}

/**
 * The in-memory club service over `data` and its `otherClubs` (all its state is in them): each
 * call about a club goes to that club's data (its first argument, the club id; `data`'s when no
 * club has it); GET /me/clubs lists the signed-in account's clubs; Create club adds one, up to
 * CLUBS_PER_USER_MAX of the account's own. Inputs go through the shared schemas, as the club
 * API's do.
 */
export function createMemoryClubApi(
  data: MemoryClubData,
  options: MemoryClubApiOptions = {},
): ClubApiClient {
  const userId = options.userId ?? SIGNED_IN.userId;
  const signEntitlement = options.signEntitlement ?? ((entitlement) => entitlement);
  const contextOf = (club: MemoryClubData): ClubContext => ({
    data: club,
    userId,
    signEntitlement,
  });
  const all = () => [data, ...(data.otherClubs ?? [])];
  const account: AccountContext = { data, clubs: () => all().map(contextOf), contextOf };
  const forClub = (clubId: unknown) => contextOf(all().find((c) => c.club?.id === clubId) ?? data);
  const routed = Object.fromEntries(
    Object.keys(oneClubCalls(contextOf(data))).map((name) => [
      name,
      (clubId: unknown, ...rest: unknown[]) => {
        const calls = oneClubCalls(forClub(clubId)) as Record<
          string,
          (...args: unknown[]) => unknown
        >;
        return calls[name]!(clubId, ...rest);
      },
    ]),
  );
  return answering({
    ...routed,
    ...accountCalls(account),
    ...operatorCalls(account),
    ...compPlanCalls(account),
  });
}
