/**
 * The club sync for ClubStateProvider: one at a time (singleFlight), never the same queued edit
 * sent twice at once; what it last did (map edits sent, invites refused, the map behind).
 */
import { useCallback, useRef, useState } from 'react';

import type { SqlDatabase } from '../db/types';
import { runClubSync } from './clubSyncRun';
import type { ClubServices } from './clubState';
import type { Renumbered, SentEdits } from './edits';
import { sendQueuedName } from './nameSync';
import { signedInUserId } from './signedIn';
import { singleFlight } from './singleFlight';
import type { InviteRefusal, SyncResult } from './sync';

export type ClubSyncDeps = {
  db: SqlDatabase;
  services: ClubServices;
  now: () => number;
  load: (renumbered?: readonly Renumbered[]) => Promise<void>;
};

/** When this phone's map edits last reached each club (ms), by club id. */
function useMapSentAt(now: () => number) {
  const [mapSentAt, setMapSentAt] = useState<Record<string, number>>({});
  const markMapSent = useCallback(
    (clubIds: readonly string[]) => {
      if (clubIds.length === 0) return;
      const sentAt = now();
      setMapSentAt((was) => ({ ...was, ...Object.fromEntries(clubIds.map((id) => [id, sentAt])) }));
    },
    [now],
  );
  return { mapSentAt, markMapSent };
}

/** Sends a renamed hunter's queued name to their clubs (signed in only; never for free users). */
function useSendName({ db, services: { api, session }, now }: ClubSyncDeps) {
  return useCallback(async () => {
    const userId = api && (await signedInUserId(session));
    return api && userId ? sendQueuedName(db, api, userId, now()) : { failed: 0 };
  }, [api, db, now, session]);
}

/** What the last sync did: how many downloaded every club, invites refused, the map behind. */
function useSyncOutcome() {
  const downloads = useRef(0);
  const [inviteRefusals, setInviteRefusals] = useState<Record<string, InviteRefusal>>({});
  const [mapBehind, setMapBehind] = useState(false);
  const onSynced = useCallback(({ failed, refused }: SyncResult) => {
    if (failed.length === 0) {
      downloads.current += 1;
      setMapBehind(false);
    }
    // Said on the Club tab and the join screen, not counted as "could not reach the club".
    setInviteRefusals(Object.fromEntries(refused.map((r) => [r.clubId, r.reason])));
  }, []);
  /** How many syncs downloaded every club so far. */
  const downloadCount = useCallback(() => downloads.current, []);
  return { inviteRefusals, setInviteRefusals, mapBehind, setMapBehind, onSynced, downloadCount };
}

export function useClubSync(deps: ClubSyncDeps) {
  const { db, services, now, load } = deps;
  const { api, secrets, session, mapPacks: mapPackSync } = services;
  /** When the last sync started (ms). */
  const lastSync = useRef(-Infinity);
  const [syncFlight] = useState(() => singleFlight<{ failed: number }>());
  const [packFlight] = useState(() => singleFlight<void>());
  const { mapSentAt, markMapSent } = useMapSentAt(now);
  const sendName = useSendName(deps);
  const { onSynced, ...outcome } = useSyncOutcome();
  const syncOnce = useCallback(async () => {
    if (!api || !(await session.isSignedIn())) return { failed: 0 };
    lastSync.current = now();
    const onSent = ({ changed }: SentEdits) => markMapSent(changed);
    const run = { db, api, secrets, session, now, mapPackSync, packFlight, sendName, load };
    return runClubSync({ ...run, onSent, onSynced });
  }, [
    api,
    db,
    load,
    mapPackSync,
    markMapSent,
    now,
    onSynced,
    packFlight,
    secrets,
    sendName,
    session,
  ]);
  /**
   * Redeems invites, sends queued edits and downloads every club. A call while a sync is on the
   * way waits for one more after it (shared by every call meanwhile), so what was saved before the
   * call is sent and downloaded.
   */
  const sync = useCallback(() => syncFlight(syncOnce), [syncFlight, syncOnce]);
  return { sync, mapSentAt, markMapSent, lastSync, packFlight, sendName, ...outcome };
}
