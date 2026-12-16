import { useCallback, useEffect, useState } from 'react';

import { listMapPacks, type MapPack } from './mapPacks';
import {
  deleteDownload,
  resumeDownloads,
  retryDownload,
  startDownload,
  type DownloadProgress,
  type DownloadRequest,
} from './offline';
import { recordCaught } from '../crash/recordCaught';
import { useAppDatabase } from '../db/useAppDatabase';

/**
 * Downloaded areas from the local DB, plus live progress for running downloads. Unfinished ones
 * are picked up first, and the list is read however that went (a failure is recorded).
 */
export function useMapPacks() {
  const db = useAppDatabase();
  const [packs, setPacks] = useState<MapPack[]>([]);
  const [progress, setProgress] = useState<Record<string, number>>({});

  const refresh = useCallback(async () => setPacks(await listMapPacks(db)), [db]);

  const onProgress = useCallback(
    (update: DownloadProgress) => {
      setProgress((current) => ({ ...current, [update.packId]: update.percentage }));
      if (update.done) void refresh();
    },
    [refresh],
  );

  useEffect(() => {
    void resumeDownloads(db, onProgress).finally(refresh).catch(recordCaught);
  }, [db, onProgress, refresh]);

  const start = useCallback(
    async (request: DownloadRequest) => {
      await startDownload(db, request, onProgress);
      await refresh();
    },
    [db, onProgress, refresh],
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteDownload(db, id);
      await refresh();
    },
    [db, refresh],
  );

  const retry = useCallback(
    async (id: string) => {
      try {
        await retryDownload(db, id, onProgress);
      } finally {
        await refresh();
      }
    },
    [db, onProgress, refresh],
  );

  return { packs, progress, start, remove, retry };
}

/**
 * The areas downloaded on this phone, read once (no downloads started or resumed): where a map
 * with no fix and no club ground opens (the shared mapResetTarget), and which layers its picker
 * badges Offline. A phone whose database cannot be read has none.
 */
export function useSavedMaps(): MapPack[] {
  const db = useAppDatabase();
  const [packs, setPacks] = useState<MapPack[]>([]);
  useEffect(() => {
    let live = true;
    void Promise.resolve()
      .then(() => listMapPacks(db))
      .then(
        (found) => live && setPacks(found),
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [db]);
  return packs;
}
