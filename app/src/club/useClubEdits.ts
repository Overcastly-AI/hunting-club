/**
 * A club admin's map and club edits for ClubStateProvider (edits.ts): saved on this phone, shown
 * at once, then sent in the background by a sync.
 */
import { useCallback, useMemo } from 'react';

import type { SqlDatabase } from '../db/types';
import type { ClubState } from './clubState';
import {
  queueClubDetails,
  queueProperty,
  queuePropertyDelete,
  queueStand,
  queueStandDelete,
  queueZone,
  queueZoneDelete,
} from './edits';
import { dismissRefusedEdit } from './refusals';

/** Saves one edit on the phone (with the time it was made). */
type QueueEdit<T> = (db: SqlDatabase, clubId: string, edit: T, now: number) => Promise<unknown>;

type ClubEdits = Pick<
  ClubState,
  | 'saveProperty'
  | 'deleteProperty'
  | 'saveClubDetails'
  | 'saveStand'
  | 'saveZone'
  | 'deleteStand'
  | 'deleteZone'
  | 'dismissRefusedEdit'
>;

export function useClubEdits(
  db: SqlDatabase,
  now: () => number,
  reload: () => Promise<void>,
  sync: () => Promise<unknown>,
): ClubEdits {
  /**
   * After an edit is saved here: shown at once, then sent in the background by a sync (one at a
   * time, so after any download already on the way). Offline is normal: it waits queued.
   */
  const afterEdit = useCallback(async () => {
    await reload();
    void sync().catch(() => undefined);
  }, [reload, sync]);
  const dismissRefused = useCallback(
    async (key: string) => {
      await dismissRefusedEdit(db, key);
      await reload();
    },
    [db, reload],
  );
  const queued = useMemo(() => {
    const edit =
      <T>(queue: QueueEdit<T>) =>
      async (clubId: string, item: T) => {
        await queue(db, clubId, item, now());
        return afterEdit();
      };
    return {
      saveProperty: edit(queueProperty),
      deleteProperty: edit(queuePropertyDelete),
      saveClubDetails: edit(queueClubDetails),
      saveStand: edit(queueStand),
      saveZone: edit(queueZone),
      deleteStand: edit(queueStandDelete),
      deleteZone: edit(queueZoneDelete),
    };
  }, [afterEdit, db, now]);
  return useMemo(
    () => ({ ...queued, dismissRefusedEdit: dismissRefused }),
    [queued, dismissRefused],
  );
}
