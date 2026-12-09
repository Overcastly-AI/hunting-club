import { Paths } from 'expo-file-system';

import { formatBytes } from '@huntclub/shared';

/**
 * Room a map download always leaves free on the phone, beyond its own size: the database's
 * safety writes (check-ins, Ask for a Hand, overdue alerts, chat; SQLite's write-ahead log and
 * journal) must still land on a phone a map has filled.
 */
export const DISK_SPACE_MARGIN_BYTES = 200 * 1024 * 1024;

/** Refused: the phone has too little room for a download and the margin. */
export class NotEnoughSpaceError extends Error {
  constructor(readonly neededBytes: number) {
    super(
      `Not enough space on this phone. Free up about ${formatBytes(neededBytes)} and try again.`,
    );
    this.name = 'NotEnoughSpaceError';
  }
}

/**
 * The one check before a map download (club map packs, downloaded areas, iOS and Android alike):
 * throws NotEnoughSpaceError unless the phone has `bytes` free plus DISK_SPACE_MARGIN_BYTES.
 */
export function ensureRoomFor(bytes: number, free: number = Paths.availableDiskSpace): void {
  const short = bytes + DISK_SPACE_MARGIN_BYTES - free;
  if (short > 0) throw new NotEnoughSpaceError(short);
}
