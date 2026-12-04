import { Directory, File, Paths } from 'expo-file-system';

import { CLUB_MAP_PACK_FOLDER, clubMapPackFileName, type MapPackFiles } from './mapPacks';

const folder = () => new Directory(Paths.document, CLUB_MAP_PACK_FOLDER);

/** Where pack `packId`'s archive is kept once downloaded. */
export const clubMapPackFile = (packId: string) => new File(folder(), clubMapPackFileName(packId));

/**
 * Club map pack archives on the phone (iOS and Android alike). A download goes
 * to a `.part` file and is renamed only once complete, so the map never opens a
 * half-written archive.
 */
export const appMapPackFiles: MapPackFiles = {
  async download(url, packId) {
    folder().create({ idempotent: true, intermediates: true });
    const done = clubMapPackFile(packId);
    const part = new File(folder(), `${done.name}.part`);
    await File.downloadFileAsync(url, part, { idempotent: true });
    if (done.exists) done.delete();
    await part.move(done);
    return done.uri;
  },
  async remove(localUri) {
    const file = new File(localUri);
    if (file.exists) file.delete();
  },
};
