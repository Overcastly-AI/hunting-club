/** The ClubState value ClubStateProvider gives the screens, put together from its hooks. */
import { hasClubFeatures, type MemberJoin } from '@huntclub/shared';
import { useCallback, useMemo, type Dispatch, type SetStateAction } from 'react';

import type { MyProfile } from '../db/appState';
import { queueHarvestUpload, type SharedPlace } from '../harvest/clubUpload';
import type { LocalHarvest } from '../harvest/harvests';
import { harvestsChanged } from '../harvest/useHarvests';
import type { ClubCallContext } from './clubCalls';
import type { ClubServices, ClubState } from './clubState';
import type { ClubEntitlement } from './entitlement';
import { loadClubMembers } from './members';
import { signedInUserId } from './signedIn';
import { loadClubPlan } from './store';
import { checkClubCode, joinClubFromLink, type InviteRefusal } from './sync';
import { useClubAdminCalls, useClubChoices, useClubEndCalls, useMemberCalls } from './useClubCalls';
import type { useClubData } from './useClubData';
import { useClubEdits } from './useClubEdits';
import type { useClubSync } from './useClubSync';
import { useMapChangedElsewhere } from './useClubSyncTriggers';

type ClubData = ReturnType<typeof useClubData>;
type ClubSync = ReturnType<typeof useClubSync>;

/** Joining from a link, a harvest's upload, and reading a club's plan and roster. */
function useClubLocal(
  { api, db, secrets, session, sync, reload }: ClubCallContext,
  now: () => number,
  radioClubId: string | undefined,
  radioEntitlement: ClubEntitlement | null,
  setInviteRefusals: Dispatch<SetStateAction<Record<string, InviteRefusal>>>,
): Pick<ClubState, 'join' | 'checkCode' | 'uploadHarvest' | 'loadPlan' | 'loadMembers'> {
  const uploadHarvest = useCallback(
    async (harvest: LocalHarvest, place: SharedPlace) => {
      if (!api || !radioClubId || !hasClubFeatures(radioEntitlement, now())) return false;
      const userId = await signedInUserId(session);
      if (!userId) return false;
      await queueHarvestUpload(db, radioClubId, harvest, place, userId, now());
      harvestsChanged();
      void sync().catch(() => undefined);
      return true;
    },
    [api, db, now, radioClubId, radioEntitlement, session, sync],
  );
  const loadPlan = useCallback((clubId: string) => loadClubPlan(db, clubId), [db]);
  const loadMembers = useCallback((clubId: string) => loadClubMembers(db, clubId), [db]);
  const join = useCallback(
    async (url: string, profile: MemberJoin) => {
      const userId = await signedInUserId(session);
      const clubId = await joinClubFromLink(db, secrets, { url, profile, now: now(), userId });
      // A new code for a club whose invite was refused: nothing refused about this one yet.
      setInviteRefusals(({ [clubId]: _old, ...others }) => others);
      await reload();
      void sync().catch(() => undefined); // in the background; offline is fine: it syncs later
      return clubId;
    },
    [db, now, reload, secrets, session, setInviteRefusals, sync],
  );
  const checkCode = useCallback((url: string) => checkClubCode(db, secrets, url), [db, secrets]);
  return useMemo(
    () => ({ uploadHarvest, loadPlan, loadMembers, join, checkCode }),
    [uploadHarvest, loadPlan, loadMembers, join, checkCode],
  );
}

export type ClubStateInputs = {
  context: ClubCallContext;
  data: ClubData;
  clubSync: ClubSync;
  now: () => number;
  random: ClubServices['random'];
  myProfile: MyProfile | null;
  radioEntitlement: ClubEntitlement | null;
};

/** Every action ClubState offers, as one object that changes when one of them does. */
function useClubActions(inputs: ClubStateInputs) {
  const { context, clubSync, now, random, data, radioEntitlement } = inputs;
  const { db, reload } = context;
  const { sync, markMapSent, setInviteRefusals } = clubSync;
  const radioClubId = data.radio.club?.clubId;
  const mapChangedElsewhere = useMapChangedElsewhere(clubSync);
  const members = useMemberCalls(context);
  const ends = useClubEndCalls(context);
  const admin = useClubAdminCalls(context, random, markMapSent);
  const choices = useClubChoices(context, radioClubId);
  const edits = useClubEdits(db, now, reload, sync);
  const local = useClubLocal(context, now, radioClubId, radioEntitlement, setInviteRefusals);
  return useMemo(
    () => ({ mapChangedElsewhere, ...members, ...ends, ...admin, ...choices, ...edits, ...local }),
    [mapChangedElsewhere, members, ends, admin, choices, edits, local],
  );
}

export function useClubState(inputs: ClubStateInputs): ClubState {
  const { context, data, clubSync, myProfile } = inputs;
  const { api, session, reload } = context;
  const { clubs, currentClubId, signedIn, radio, refusedEdits } = data;
  const { sync, inviteRefusals, mapSentAt } = clubSync;
  const actions = useClubActions(inputs);
  return useMemo<ClubState>(
    () => ({
      clubs,
      signedIn,
      myProfile,
      radioClub: radio.club,
      currentClub: clubs.find((club) => club.id === currentClubId) ?? null,
      hiddenClubChannels: radio.hiddenClubChannels,
      cloudAvailable: api !== undefined,
      session,
      sync,
      reload,
      refusedEdits,
      inviteRefusals,
      mapSentAt,
      ...actions,
    }),
    [
      actions,
      api,
      clubs,
      currentClubId,
      inviteRefusals,
      mapSentAt,
      myProfile,
      radio,
      refusedEdits,
      reload,
      session,
      signedIn,
      sync,
    ],
  );
}
