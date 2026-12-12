/**
 * Club state for the whole app: the clubs saved on this phone, the signed-in
 * session, and sync. Provides the cached entitlement to club-only screens.
 * Nothing here runs for a free user until they join a club or tap Sign in.
 */
import { type ReactNode, useMemo, useState } from 'react';

import type { MyProfile } from '../db/appState';
import type { SqlDatabase } from '../db/types';
import { useAppDatabase } from '../db/useAppDatabase';
import { useProfile } from '../profile/ProfileProvider';
import {
  ClubContext,
  ClubGroundContext,
  ClubMapBehindContext,
  ClubMapPacksContext,
  PropertySelectionContext,
  type PropertySelection,
} from './clubContexts';
import type { ClubServices } from './clubState';
import { ClubEntitlementContext, entitlementOf } from './entitlement';
import type { ClubGround, LocalClub } from './store';
import { useClubData } from './useClubData';
import { useClubState } from './useClubState';
import { useClubSync } from './useClubSync';
import { useClubSyncTriggers } from './useClubSyncTriggers';

export {
  ClubGroundContext,
  PropertySelectionContext,
  useClub,
  useClubGround,
  useClubMapBehind,
  useClubMapPacks,
  useClubOrNull,
  usePropertySelection,
  type PropertySelection,
} from './clubContexts';
export {
  CLUB_SYNC_ON_RETURN_GAP_MS,
  type ClubCallOutcome,
  type ClubEndOutcome,
  type ClubServices,
  type ClubState,
  type CreateClubOutcome,
  type DeleteAccountOutcome,
  type PolicyOutcome,
  type ResetKeyOutcome,
} from './clubState';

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

// Paid features (the board, the Map tab's club layers, a harvest's upload) follow the club the
// radio hunts with, as the board's stands and the map's ground do: never another club's plan.
function useRadioEntitlement(clubs: readonly LocalClub[], radioClubId: string | undefined) {
  return useMemo(() => {
    const club = clubs.find((c) => c.id === radioClubId);
    return club ? entitlementOf(club) : null;
  }, [clubs, radioClubId]);
}

/** The property picked to look at; one that is gone (deleted, another club on the radio) is none. */
function usePropertySelectionState(ground: ClubGround | null): PropertySelection {
  const [selectedPropertyId, selectProperty] = useState<string | null>(null);
  const selectedId =
    ground?.properties.some((p) => p.id === selectedPropertyId) === true
      ? selectedPropertyId
      : null;
  return useMemo(() => ({ propertyId: selectedId, selectProperty }), [selectedId]);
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
  const { api, secrets, session, random } = services;
  const data = useClubData(db, services);
  const savedProfile = useProfile().profile; // undefined while loading
  const myProfile: MyProfile | null = savedProfile ?? null;
  const syncDeps = { db, services, now, load: data.load };
  const clubSync = useClubSync(syncDeps);
  useClubSyncTriggers(syncDeps, clubSync, data.reload, savedProfile);
  const context = { api, db, secrets, session, sync: clubSync.sync, reload: data.reload };
  const radioEntitlement = useRadioEntitlement(data.clubs, data.radio.club?.clubId);
  const inputs = { context, data, clubSync, now, random, myProfile, radioEntitlement };
  const state = useClubState(inputs);
  const selection = usePropertySelectionState(data.ground);

  return (
    <ClubContext.Provider value={state}>
      <ClubEntitlementContext.Provider value={radioEntitlement}>
        <ClubMapPacksContext.Provider value={data.mapPacks}>
          <ClubGroundContext.Provider value={data.ground}>
            <PropertySelectionContext.Provider value={selection}>
              <ClubMapBehindContext.Provider value={clubSync.mapBehind}>
                {children}
              </ClubMapBehindContext.Provider>
            </PropertySelectionContext.Provider>
          </ClubGroundContext.Provider>
        </ClubMapPacksContext.Provider>
      </ClubEntitlementContext.Provider>
    </ClubContext.Provider>
  );
}
