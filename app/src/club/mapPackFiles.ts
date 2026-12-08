import { Directory, File, Paths } from 'expo-file-system';

import { CLUB_MAP_PACK_FOLDER, clubMapPackFileName, type MapPackFiles } from './mapPacks';

const folder = () => new Directory(Paths.document, CLUB_MAP_PACK_FOLDER);

/** Where pack `packId`'s archive is kept once downloaded. */
export const clubMapPackFile = (packId: string) => new File(folder(), clubMapPackFileName(packId));

/**
 * Puts the finished download in pack `packId`'s place. An archive already there (a rebuilt pack
 * keeps its id, and so its file) is set aside, not deleted, until the new one is in: if the move
 * fails, it goes back, so the offline map keeps the pack the database still points to. A move
 * points the File it is called on at the new place, so each step uses its own File.
 */
async function moveIntoPlace(part: File, packId: string): Promise<void> {
  const old = clubMapPackFile(packId);
  if (!old.exists) return part.move(clubMapPackFile(packId));
  const aside = new File(folder(), `${old.name}.old`);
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
 * Club map pack archives on the phone (iOS and Android alike). A download goes
 * to a `.part` file and is moved into place only once complete, so the map never opens a
 * half-written archive, and never loses the one it has (moveIntoPlace).
 */
export const appMapPackFiles: MapPackFiles = {
  async download(url, packId) {
    folder().create({ idempotent: true, intermediates: true });
    const part = new File(folder(), `${clubMapPackFileName(packId)}.part`);
    await File.downloadFileAsync(url, part, { idempotent: true });
    await moveIntoPlace(part, packId);
    return clubMapPackFile(packId).uri;
  },
  async remove(localUri) {
    const file = new File(localUri);
    if (file.exists) file.delete();
  },
};
