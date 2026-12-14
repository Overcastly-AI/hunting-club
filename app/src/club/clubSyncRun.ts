/**
 * One club sync, as ClubStateProvider runs it (useClubSync, one at a time): map edits waiting go
 * first, so the download that follows has them; then every club is downloaded.
 */
import type { ClubApiClient, ClubSession } from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';
import { harvestsChanged } from '../harvest/useHarvests';
import type { SecureStorage } from '../storage/secure';
import {
  EDITS_NOT_SENT,
  reapplyQueuedEdits,
  sendQueuedEdits,
  type Renumbered,
  type SentEdits,
} from './edits';
import type { MapPackSync } from './mapPacks';
import { signedInUserId } from './signedIn';
import { syncAllClubs, syncMapPacks, type SyncResult } from './sync';

export type ClubSyncRun = {
  db: SqlDatabase;
  api: ClubApiClient;
  secrets: SecureStorage;
  session: ClubSession;
  now: () => number;
  mapPackSync: MapPackSync | undefined;
  /** The map-pack downloads, one at a time, never awaited by a sync. */
  packFlight: (work: () => Promise<void>) => Promise<void>;
  /** Map edits reached their clubs (StandListSync says so over the radio). */
  onSent: (sent: SentEdits) => void;
  /** Every club was downloaded (failed is empty), and which invites were refused. */
  onSynced: (synced: SyncResult) => void;
  /** Sends a renamed hunter's queued name to their clubs. */
  sendName: () => Promise<{ failed: number }>;
  /** Reads the clubs again; `renumbered` (from the edits) goes to the radio once. */
  load: (renumbered?: readonly Renumbered[]) => Promise<void>;
};

/**
 * Sends the signed-in account's queued edits (never throws: not sent counts as nothing sent) and
 * notes them. Another account's wait for it (outbox.ts).
 */
async function sendEdits({ db, api, session, now, onSent }: ClubSyncRun): Promise<SentEdits> {
  const userId = await signedInUserId(session).catch(() => undefined);
  const edits = userId
    ? await sendQueuedEdits(db, api, userId, now()).catch(() => EDITS_NOT_SENT)
    : EDITS_NOT_SENT;
  onSent(edits);
  return edits;
}

/** Downloads every club; any edit still waiting stays on the map over it, even if a club failed. */
async function downloadClubs(run: ClubSyncRun): Promise<SyncResult> {
  const { db, api, secrets, session, now } = run;
  const userId = await signedInUserId(session);
  try {
    return await syncAllClubs(db, api, secrets, now(), userId);
  } finally {
    await reapplyQueuedEdits(db, userId, now());
  }
}

/** Map packs (large files) download after the sync, in the background, then show. */
function startMapPacks(run: ClubSyncRun, clubIds: string[]): void {
  const { db, api, mapPackSync, now, packFlight, load } = run;
  if (!mapPackSync || clubIds.length === 0) return;
  void packFlight(() =>
    syncMapPacks(db, api, mapPackSync, clubIds, now()).then(() => load()),
  ).catch(() => undefined);
}

/** One sync (signed in, with the club API); returns how many things failed. */
export async function runClubSync(run: ClubSyncRun): Promise<{ failed: number }> {
  let edits = await sendEdits(run);
  // A harvest the club saved or refused: its row in My harvests says so.
  if (edits.harvests > 0) harvestsChanged();
  const synced = await downloadClubs(run);
  // An edit the club map moved under goes once more, laid on the club map just downloaded.
  if (edits.mapChanged > 0) {
    const again = await sendEdits(run);
    edits = { ...again, renumbered: [...edits.renumbered, ...again.renumbered] };
  }
  run.onSynced(synced);
  startMapPacks(run, synced.synced);
  // After invites are redeemed, so a newly joined club gets the latest name too.
  const name = await run.sendName().catch(() => ({ failed: 1 }));
  // A place this phone made offline that the club gave another mesh id: the radio announces
  // a check-in there again under it.
  await run.load(edits.renumbered);
  return { failed: synced.failed.length + name.failed + edits.failed };
}
