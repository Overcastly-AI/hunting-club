/**
 * ClubStateProvider's actions that change a club: the club service's (clubCalls.ts), and the
 * hunter's own choices on this phone.
 */
import {
  memberActionProblem,
  type ClubApiClient,
  type ClubCreateRequest,
  type LocationPolicy,
  type MemberAccessUpdate,
  type MemberJoin,
} from '@huntclub/shared';
import { newClubChannelKey } from '@huntclub/mesh';
import { useCallback, useMemo } from 'react';

import { randomBytes } from '../radio/random';
import {
  callClub,
  createClubOnService,
  deleteAccountOnService,
  endClubOnService,
  type ClubCallContext,
} from './clubCalls';
import type { ClubServices, ClubState, PolicyOutcome, ResetKeyOutcome } from './clubState';
import { clubCopy } from './copy';
import { saveCurrentClubId, saveHeardClubPolicy, saveRadioClubId, saveShowExact } from './store';

type ClubCalls<K extends keyof ClubState> = Pick<ClubState, K>;

/** A club admin's member actions: refused in the shared words, or offline; then a sync. */
export function useMemberCalls({
  api,
  sync,
}: ClubCallContext): ClubCalls<'setMemberAccess' | 'renameMember' | 'removeMember'> {
  const memberCall = useCallback(
    (call: (client: ClubApiClient) => Promise<unknown>) =>
      // The roster on this phone (and the Members screen) follows the change.
      callClub(api, call, memberActionProblem, async () => {
        await sync().catch(() => undefined);
      }),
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
  return useMemo(
    () => ({ setMemberAccess, renameMember, removeMember }),
    [setMemberAccess, renameMember, removeMember],
  );
}

/** Delete account, Leave club and Delete club. */
export function useClubEndCalls({
  api,
  db,
  secrets,
  session,
  reload,
}: ClubCallContext): ClubCalls<'deleteAccount' | 'leaveClub' | 'deleteClub'> {
  const deleteAccount = useCallback(
    () => deleteAccountOnService({ api, db, secrets, session, reload }),
    [api, db, reload, secrets, session],
  );
  const leaveClub = useCallback(
    async (clubId: string) => {
      const userId = (await session.user())?.userId;
      if (!userId) return { status: 'failed' } as const;
      return endClubOnService({ api, db, secrets, reload }, clubId, (client) =>
        client.removeMember(clubId, userId),
      );
    },
    [api, db, reload, secrets, session],
  );
  const deleteClub = useCallback(
    (clubId: string) =>
      endClubOnService({ api, db, secrets, reload }, clubId, (client) => client.deleteClub(clubId)),
    [api, db, reload, secrets],
  );
  return useMemo(
    () => ({ deleteAccount, leaveClub, deleteClub }),
    [deleteAccount, leaveClub, deleteClub],
  );
}

/** A club admin's location policy and club key (need signal). */
export function useClubAdminCalls(
  { api, sync }: ClubCallContext,
  random: ClubServices['random'],
  markMapSent: (clubIds: readonly string[]) => void,
): ClubCalls<'setLocationPolicy' | 'resetClubKey'> {
  const setLocationPolicy = useCallback(
    (clubId: string, policy: LocationPolicy): Promise<PolicyOutcome> =>
      callClub(
        api,
        (client) => client.updateClub(clubId, { locationPolicy: policy }),
        // Zone only waiting for members' apps: the club says how many (never names).
        (error) => (error.code === 'conflict' ? error.message : clubCopy.location.refused),
        async () => {
          await sync().catch(() => undefined);
          // The radio says so to the club (StandListSync), so phones with no signal follow.
          markMapSent([clubId]);
        },
      ),
    [api, markMapSent, sync],
  );
  const randomSource = random ?? randomBytes;
  const resetClubKey = useCallback(
    async (clubId: string): Promise<ResetKeyOutcome> => {
      if (!api) return 'failed';
      try {
        await api.resetClubKey(clubId, { channelKey: newClubChannelKey(randomSource) });
      } catch {
        return 'failed';
      }
      // The admin's own radio follows the new key (sync keeps admins' keys).
      await sync().catch(() => undefined);
      return 'reset';
    },
    [api, randomSource, sync],
  );
  return useMemo(() => ({ setLocationPolicy, resetClubKey }), [setLocationPolicy, resetClubKey]);
}

/** The hunter's own choices on this phone (work offline), and Create club. */
export function useClubChoices(
  context: ClubCallContext,
  radioClubId: string | undefined,
): ClubCalls<
  'chooseRadioClub' | 'showClub' | 'setShowExact' | 'locationPolicyHeard' | 'createClub'
> {
  const { api, db, session, sync, reload } = context;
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
  const setShowExact = useCallback(
    async (clubId: string, on: boolean) => {
      await saveShowExact(db, clubId, on);
      await reload();
    },
    [db, reload],
  );
  const locationPolicyHeard = useCallback(
    async (policy: LocationPolicy) => {
      if (!radioClubId) return;
      await saveHeardClubPolicy(db, radioClubId, policy);
      await reload();
    },
    [db, radioClubId, reload],
  );
  const createClub = useCallback(
    (request: ClubCreateRequest) =>
      createClubOnService({ api, db, session, sync }, radioClubId, request),
    [api, db, radioClubId, session, sync],
  );
  return useMemo(
    () => ({ chooseRadioClub, showClub, setShowExact, locationPolicyHeard, createClub }),
    [chooseRadioClub, showClub, setShowExact, locationPolicyHeard, createClub],
  );
}
