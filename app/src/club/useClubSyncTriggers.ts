/**
 * What starts a club sync in ClubStateProvider: startup, coming back to the app, a rename, and
 * the radio hearing that the club's map changed on another phone.
 */
import { useCallback, useEffect, useRef } from 'react';

import { recordCaught } from '../crash/recordCaught';
import type { MyProfile } from '../db/appState';
import { appAway } from '../notifications/away';
import { CLUB_SYNC_ON_RETURN_GAP_MS } from './clubState';
import { tidyClubMapPacks } from './mapPacks';
import type { ClubSyncDeps, useClubSync } from './useClubSync';

type ClubSync = ReturnType<typeof useClubSync>;

/**
 * The radio heard that the club's map changed on another phone: syncs, and if that can't be
 * done now (no signal, signed out), the map is behind until a sync is.
 */
export function useMapChangedElsewhere({ sync, downloadCount, setMapBehind }: ClubSync) {
  return useCallback(async () => {
    const before = downloadCount();
    await sync().catch(() => undefined);
    // Not downloaded (no signal, signed out): it updates at the next sync that is.
    if (downloadCount() === before) setMapBehind(true);
  }, [downloadCount, setMapBehind, sync]);
}

export function useClubSyncTriggers(
  { db, services, now }: ClubSyncDeps,
  { sync, lastSync, packFlight, sendName }: ClubSync,
  reload: () => Promise<void>,
  /** The hunter's saved profile; undefined while loading. */
  savedProfile: MyProfile | null | undefined,
) {
  const { away = appAway, mapPacks: mapPackSync } = services;
  // Back on screen: sync, at most every CLUB_SYNC_ON_RETURN_GAP_MS (another phone's edits).
  useEffect(
    () =>
      away.onChange((isAway) => {
        if (isAway || now() - lastSync.current < CLUB_SYNC_ON_RETURN_GAP_MS) return;
        void sync().catch(() => undefined);
      }),
    [away, lastSync, now, sync],
  );

  // Once at startup, before any map pack download (the same one-at-a-time run): the club map
  // pack folder loses what the database doesn't list (a crash's .part, .old or orphan archive).
  const tidied = useRef(false);
  useEffect(() => {
    if (!mapPackSync || tidied.current) return;
    tidied.current = true;
    void packFlight(() => tidyClubMapPacks(db, mapPackSync.files)).catch(() => undefined);
  }, [db, mapPackSync, packFlight]);

  // Load once, then sync when signed in (silently: offline is normal in the field). A failed
  // read (a keystore hiccup) goes in the error log, and the sync still runs: it reads them again.
  useEffect(() => {
    void reload()
      .catch((error: unknown) => recordCaught(error))
      .then(() => sync())
      .catch(() => undefined);
  }, [reload, sync]);

  // A rename (not the profile loading) goes out at once when it can; else it waits queued.
  const lastProfile = useRef(savedProfile);
  useEffect(() => {
    const previous = lastProfile.current;
    lastProfile.current = savedProfile;
    if (previous !== undefined && previous !== savedProfile) void sendName().catch(() => undefined);
  }, [savedProfile, sendName]);
}
