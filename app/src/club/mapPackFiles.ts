import { Directory, File, Paths } from 'expo-file-system';

import { SIGNATURE_BYTES, signatureProblem } from '@huntclub/pmtiles/format';
import { promised } from '@huntclub/shared';

import { ensureRoomFor } from '../storage/diskSpace';
import {
  CLUB_MAP_PACK_FOLDER,
  clubMapPackFileName,
  clubMapPackIdOf,
  type MapPackFiles,
} from './mapPacks';

const folder = () => new Directory(Paths.document, CLUB_MAP_PACK_FOLDER);

/** A download on its way, moved into place once complete and checked. */
const PART = '.part';
/** An archive set aside while a rebuilt one replaces it (moveIntoPlace). */
const ASIDE = '.old';

/**
 * Where pack `packId`'s archive is kept once downloaded: worked out each time from the app's
 * documents folder, which iOS moves when the app is updated, so never saved.
 */
export const clubMapPackFile = (packId: string) => new File(folder(), clubMapPackFileName(packId));

const partFile = (packId: string) => new File(folder(), `${clubMapPackFileName(packId)}${PART}`);

/** A finished download that is not the archive the club listed (a captive portal's page, cut short). */
export class BadMapPackError extends Error {
  constructor(packId: string, problem: string) {
    super(`Map pack ${packId}: ${problem}`);
    this.name = 'BadMapPackError';
  }
}

/** Why `file` is not the `sizeBytes`-long PMTiles archive listed, else null. */
async function archiveProblem(file: File, sizeBytes: number): Promise<string | null> {
  if (file.size !== sizeBytes) return `${file.size ?? 0} bytes, expected ${sizeBytes}`;
  const handle = file.open();
  try {
    return signatureProblem(await handle.readBytes(SIGNATURE_BYTES));
  } finally {
    handle.close();
  }
}

/**
 * Puts the finished download in pack `packId`'s place. An archive already there (a rebuilt pack
 * keeps its id, and so its file) is set aside, not deleted, until the new one is in: if the move
 * fails, it goes back, so the offline map keeps the pack the database still points to. A move
 * points the File it is called on at the new place, so each step uses its own File.
 */
async function moveIntoPlace(part: File, packId: string): Promise<void> {
  const old = clubMapPackFile(packId);
  if (!old.exists) return part.move(clubMapPackFile(packId));
  const aside = new File(folder(), `${old.name}${ASIDE}`);
  if (aside.exists) aside.delete();
  await old.move(aside);
  try {
    await part.move(clubMapPackFile(packId));
  } catch (error) {
    await old.move(clubMapPackFile(packId));
    throw error;
  }
  old.delete();
}

/**
 * Club map pack archives on the phone (iOS and Android alike). A download needs room for itself
 * and the margin (ensureRoomFor), goes to a `.part` file and is moved into place only once
 * complete and checked (its listed size, the PMTiles signature), so the map never opens a
 * half-written archive or a sign-in page, and never loses the one it has (moveIntoPlace). A
 * download that fails leaves no `.part` behind.
 */
export const appMapPackFiles: MapPackFiles = {
  async download(url, packId, sizeBytes) {
    ensureRoomFor(sizeBytes);
    folder().create({ idempotent: true, intermediates: true });
    try {
      const part = partFile(packId);
      await File.downloadFileAsync(url, part, { idempotent: true });
      const problem = await archiveProblem(part, sizeBytes);
      if (problem) throw new BadMapPackError(packId, problem);
      await moveIntoPlace(part, packId);
    } catch (error) {
      const left = partFile(packId);
      if (left.exists) left.delete();
      throw error;
    }
  },
  exists: (packId) => clubMapPackFile(packId).exists,
  remove: (packId) =>
    promised(() => {
      const file = clubMapPackFile(packId);
      if (file.exists) file.delete();
    }),
  async tidy(keep) {
    const dir = folder();
    if (!dir.exists) return;
    for (const entry of dir.list()) {
      if (!(entry instanceof File)) continue;
      // An archive set aside by a replace the app stopped in the middle of, with none in its
      // place: it is the one the database lists, so it goes back.
      const setAside = entry.name.endsWith(ASIDE)
        ? clubMapPackIdOf(entry.name.slice(0, -ASIDE.length))
        : null;
      if (setAside && keep.has(setAside) && !clubMapPackFile(setAside).exists) {
        await entry.move(clubMapPackFile(setAside));
        continue;
      }
      const packId = clubMapPackIdOf(entry.name);
      if (packId === null || !keep.has(packId)) entry.delete();
    }
  },
};
