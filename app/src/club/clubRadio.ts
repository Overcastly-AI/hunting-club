/**
 * The club the radio hunts with: picked by id among the clubs listed for the account, with its
 * places and saved channels for the radio services.
 */
import type { ChannelSet } from '@huntclub/mesh';
import { pickCurrent } from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';
import type { RadioClub } from '../radio/radioServicesOptions';
import type { SecureStorage } from '../storage/secure';
import { loadClubProperties, loadClubStands, loadClubZones } from './clubPlaces';
import { savedClubChannels } from './clubSecrets';
import { renumberingOf, type Renumbered } from './edits';
import type { LocalClub } from './store';

/** The club picked for the radio (joined last, or chosen on the Club tab), by id; or null. */
export async function loadRadioClubId(db: SqlDatabase): Promise<string | null> {
  const row = await db.getFirstAsync<{ radio_club_id: string | null }>(
    'SELECT radio_club_id FROM app_state WHERE id = 1',
  );
  return row?.radio_club_id ?? null;
}

export async function saveRadioClubId(db: SqlDatabase, clubId: string): Promise<void> {
  await db.runAsync('UPDATE app_state SET radio_club_id = ? WHERE id = 1', clubId);
}

/**
 * The club the radio hunts with, of those listed for the account: the one picked by id if it is
 * listed, else the first (clubs list by name, then id, so the same one every time). Never by
 * name: two clubs can share one.
 */
export function radioClubOf<T extends { id: string }>(
  visible: readonly T[],
  pickedId: string | null,
): T | undefined {
  return pickCurrent(visible, (club) => club.id, pickedId);
}

/** What the radio uses of the clubs: the account's club, and channels it must never use. */
export type ClubRadio = {
  club: RadioClub | null;
  /** The saved channels of every club hidden from the account. */
  hiddenClubChannels: ChannelSet[];
};

/**
 * What the radio services need, from the clubs listed for the signed-in account
 * (clubsForAccount): the radio club's (radioClubOf) stands and zones with mesh ids, the admin's
 * grace time, and that club's saved channels (an admin's key from the club API, else the Club QR
 * link). Saved channels of a club hidden from the account are returned only as channels never
 * to use.
 * `renumbered`: the places the sync just gave another mesh id (edits.ts), for the radio to
 * announce a check-in there again.
 */
export async function loadClubRadio(
  db: SqlDatabase,
  secrets: Pick<SecureStorage, 'get'>,
  visible: readonly LocalClub[],
  renumbered: readonly Renumbered[] = [],
): Promise<ClubRadio> {
  const saved = await savedClubChannels(secrets);
  const hiddenClubChannels = saved
    .filter((s) => !visible.some((c) => c.id === s.clubId))
    .map((s) => s.channelSet);
  const club = radioClubOf(visible, await loadRadioClubId(db));
  if (!club) return { club: null, hiddenClubChannels };
  const [stands, zones, properties] = await Promise.all([
    loadClubStands(db, club.id),
    loadClubZones(db, club.id),
    loadClubProperties(db, club.id),
  ]);
  const renumbering = renumberingOf(club.id, renumbered);
  const channelSet = saved.find((s) => s.clubId === club.id)?.channelSet;
  return {
    club: {
      clubId: club.id,
      graceMinutes: club.graceMinutes,
      locationPolicy: club.locationPolicy,
      showExact: club.showExact,
      properties,
      stands,
      zones,
      ...(renumbering ? { renumbered: renumbering } : {}),
      ...(channelSet ? { channelSet } : {}),
    },
    hiddenClubChannels,
  };
}
