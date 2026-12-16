import { Directory, File, Paths } from 'expo-file-system';

import { SIGNATURE_BYTES, signatureProblem } from '@huntclub/pmtiles/format';
import { promised } from '@huntclub/shared';

import { ensureRoomFor } from '../storage/diskSpace';
import {
  CLUB_MAP_PACK_FOLDER,
  clubMapPackFileName,
  clubMapPackFileNames,
  clubMapPackIdOf,
  clubPackExtractFileName,
  type MapPackFiles,
  type PackFile,
} from './mapPacks';

const folder = () => new Directory(Paths.document, CLUB_MAP_PACK_FOLDER);

/** A download on its way, moved into place once complete and checked. */
const PART = '.part';
/** A file set aside while a rebuilt one replaces it (moveIntoPlace). */
const ASIDE = '.old';

/** A file of the club map pack folder, by its name there (clubMapPackFileNames). */
const packFile = (name: string) => new File(folder(), name);

/**
 * Where pack `packId`'s archive is kept once downloaded: worked out each time from the app's
 * documents folder, which iOS moves when the app is updated, so never saved.
 */
export const clubMapPackFile = (packId: string) => packFile(clubMapPackFileName(packId));

/** Where pack `packId`'s extract of a hosted archive is kept, found the same way. */
export const clubPackExtractFile = (...extract: Parameters<typeof clubPackExtractFileName>) =>
  packFile(clubPackExtractFileName(...extract));

const partFile = (name: string) => packFile(`${name}${PART}`);

/** A finished download that is not the archive the club listed (a captive portal's page, cut short). */
export class BadMapPackError extends Error {
  constructor(fileName: string, problem: string) {
    super(`Map pack file ${fileName}: ${problem}`);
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
 * Puts a finished download in its file's place. A file already there (a rebuilt pack keeps its
 * id, and so its file names) is set aside, not deleted, until the new one is in: if the move
 * fails, it goes back, so the offline map keeps the pack the database still points to. A move
 * points the File it is called on at the new place, so each step uses its own File.
 */
async function moveIntoPlace(part: File, name: string): Promise<void> {
  const old = packFile(name);
  if (!old.exists) return part.move(packFile(name));
  const aside = packFile(`${name}${ASIDE}`);
  if (aside.exists) aside.delete();
  await old.move(aside);
  try {
    await part.move(packFile(name));
  } catch (error) {
    await old.move(packFile(name));
    throw error;
  }
  old.delete();
}

/** Downloads each file to its `.part` and checks it (its listed size, the PMTiles signature). */
async function fetchParts(files: readonly PackFile[]): Promise<void> {
  for (const { name, url, sizeBytes } of files) {
    const part = partFile(name);
    await File.downloadFileAsync(url, part, { idempotent: true });
    const problem = await archiveProblem(part, sizeBytes);
    if (problem) throw new BadMapPackError(name, problem);
  }
}

/** Deletes the file named, if it is there. */
const deleteIfThere = (file: File) => {
  if (file.exists) file.delete();
};

/**
 * Club map pack files on the phone (iOS and Android alike): each pack's archive and its extracts
 * of the contours and public land. A download needs room for all of them and the margin
 * (ensureRoomFor); each goes to a `.part` file, and they are moved into place only once every one
 * is complete and checked (its listed size, the PMTiles signature), so the map never opens a
 * half-written archive or a sign-in page, and never loses the one it has (moveIntoPlace). A
 * download that fails leaves no `.part` behind.
 */
export const appMapPackFiles: MapPackFiles = {
  async download(files) {
    ensureRoomFor(files.reduce((sum, f) => sum + f.sizeBytes, 0));
    folder().create({ idempotent: true, intermediates: true });
    try {
      await fetchParts(files);
      for (const { name } of files) await moveIntoPlace(partFile(name), name);
    } catch (error) {
      for (const { name } of files) deleteIfThere(partFile(name));
      throw error;
    }
  },
  exists: (names) => names.every((name) => packFile(name).exists),
  remove: (packId) =>
    promised(() => {
      for (const name of clubMapPackFileNames(packId)) deleteIfThere(packFile(name));
    }),
  async tidy(keep) {
    const dir = folder();
    if (!dir.exists) return;
    for (const entry of dir.list()) {
      if (!(entry instanceof File)) continue;
      // A file set aside by a replace the app stopped in the middle of, with none in its place:
      // it is the one the database lists, so it goes back.
      const setAside = entry.name.endsWith(ASIDE) ? entry.name.slice(0, -ASIDE.length) : null;
      const setAsideOf = setAside === null ? null : clubMapPackIdOf(setAside);
      if (setAside && setAsideOf && keep.has(setAsideOf) && !packFile(setAside).exists) {
        await entry.move(packFile(setAside));
        continue;
      }
      const packId = clubMapPackIdOf(entry.name);
      if (packId === null || !keep.has(packId)) entry.delete();
    }
  },
};
