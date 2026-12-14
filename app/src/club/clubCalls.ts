/**
 * ClubStateProvider's calls to the club service that need signal (member actions, the location
 * policy, Delete account, Leave and Delete club, Create club), and what this phone does after.
 */
import {
  ClubApiRequestError,
  NO_CONNECTION,
  clubEndRefusal,
  createClubProblem,
  type ClubApiClient,
  type ClubCreateRequest,
  type ClubSession,
} from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';
import type { SecureStorage } from '../storage/secure';
import { forgetAccountChanges } from './outboxEnd';
import type {
  ClubCallOutcome,
  ClubEndOutcome,
  CreateClubOutcome,
  DeleteAccountOutcome,
} from './clubState';
import {
  loadClubs,
  loadRadioClubId,
  markClubLeft,
  saveCurrentClubId,
  saveRadioClubId,
  updateAdminClubKeys,
} from './store';
import { dropClubKeyChanges } from './clubSecrets';

export type ClubCallContext = {
  api: ClubApiClient | undefined;
  db: SqlDatabase;
  secrets: SecureStorage;
  session: ClubSession;
  sync: () => Promise<unknown>;
  reload: () => Promise<void>;
};

type ServiceCall = (client: ClubApiClient) => Promise<unknown>;

/** The club service refused (by a rule, not for want of signal): its error, else null. */
const refusalOf = (error: unknown): ClubApiRequestError | null =>
  error instanceof ClubApiRequestError && error.code !== 'network' ? error : null;

/**
 * A change on the club service: refused (in `reasonOf`'s words) or offline; once saved,
 * `afterSaved` (a sync, so this phone follows).
 */
export async function callClub(
  api: ClubApiClient | undefined,
  call: ServiceCall,
  reasonOf: (error: ClubApiRequestError) => string,
  afterSaved: () => Promise<void>,
): Promise<ClubCallOutcome> {
  if (!api) return { status: 'offline' };
  try {
    await call(api);
  } catch (error) {
    const refused = refusalOf(error);
    return refused ? { status: 'refused', reason: reasonOf(refused) } : { status: 'offline' };
  }
  await afterSaved();
  return { status: 'saved' };
}

/**
 * Ends these clubs on this phone as a sync does when taken off a roster (markClubLeft): their
 * radio links stay, free; the admin radio keys for them are forgotten, and any code held for them
 * (its invite would join the club again).
 */
async function endClubsHere(db: SqlDatabase, secrets: SecureStorage, clubIds: readonly string[]) {
  for (const clubId of clubIds) await markClubLeft(db, clubId);
  await updateAdminClubKeys(secrets, (keys) => {
    for (const clubId of clubIds) delete keys[clubId];
  });
  await dropClubKeyChanges(secrets, clubIds);
}

/** Delete account on the club service, then its clubs end here and the phone signs out. */
export async function deleteAccountOnService({
  api,
  db,
  secrets,
  session,
  reload,
}: Omit<ClubCallContext, 'sync'>): Promise<DeleteAccountOutcome> {
  if (!api) return { status: 'offline' };
  const userId = (await session.user())?.userId;
  try {
    await api.deleteMyAccount();
  } catch (error) {
    const refused = refusalOf(error);
    if (!refused) return { status: 'offline' };
    return refused.code === 'sole_admin'
      ? { status: 'refused', clubs: refused.clubs }
      : { status: 'failed' };
  }
  // Its clubs keep only the radio links scanned from Club QR codes (free, the mesh's own).
  const ended = (await loadClubs(db))
    .filter((club) => userId !== undefined && club.memberUserId === userId)
    .map((club) => club.id);
  await endClubsHere(db, secrets, ended);
  // What it was still waiting to send (its name) goes with it, never to whoever signs in next.
  if (userId) await db.withTransactionAsync((tx) => forgetAccountChanges(tx, userId));
  await session.signOut();
  await reload();
  return { status: 'deleted' };
}

/** Leave club or Delete club on the club service, then the club ended on this phone. */
export async function endClubOnService(
  { api, db, secrets, reload }: Omit<ClubCallContext, 'session' | 'sync'>,
  clubId: string,
  call: ServiceCall,
): Promise<ClubEndOutcome> {
  if (!api) return { status: 'offline' };
  try {
    await call(api);
  } catch (error) {
    const refused = refusalOf(error);
    if (!refused) return { status: 'offline' };
    const refusal = clubEndRefusal(refused);
    return refusal ? { status: 'refused', refusal } : { status: 'failed' };
  }
  await endClubsHere(db, secrets, [clubId]);
  await reload();
  return { status: 'done' };
}

/** Create club on the club service: then it is the club shown, and the radio stays with its club. */
export async function createClubOnService(
  { api, db, session, sync }: Omit<ClubCallContext, 'secrets' | 'reload'>,
  radioClubId: string | undefined,
  request: ClubCreateRequest,
): Promise<CreateClubOutcome> {
  if (!api || !(await session.isSignedIn())) return { status: 'problem', words: NO_CONNECTION };
  let clubId: string;
  try {
    clubId = (await api.createClub(request)).id;
  } catch (error) {
    return { status: 'problem', words: createClubProblem(error) };
  }
  // The radio stays with its club: never moved to a new club that lists before it.
  if (radioClubId && (await loadRadioClubId(db)) === null) await saveRadioClubId(db, radioClubId);
  await saveCurrentClubId(db, clubId);
  await sync().catch(() => undefined);
  return { status: 'created', clubId };
}
