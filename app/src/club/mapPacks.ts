/**
 * Club map packs on this phone (Milestone 12; one per property from Milestone 15): the newest
 * ready PMTiles archive per property and tile source, with its extracts of our contours and public
 * land, downloaded while online and used by the map offline. The files live in the app's
 * documents folder; this table says which is which.
 */
import {
  APP_LABELS,
  type ArchiveServiceId,
  type Bounds,
  type ClubApiClient,
  HOSTED_ARCHIVES,
  type HostedArchive,
  hostedArchivePackKey,
  type MapPack,
  mapPackUrl,
  packExtracts,
  type WEB_DOMAINS,
} from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';

/** The folder, in the app's documents, that holds downloaded club map pack archives. */
export const CLUB_MAP_PACK_FOLDER = 'club-map-packs';

const ARCHIVE_EXTENSION = '.pmtiles';

/** A downloaded archive's file name in that folder. */
export const clubMapPackFileName = (packId: string) => `${packId}${ARCHIVE_EXTENSION}`;

/**
 * A pack's extract of a hosted archive in that folder, beside its archive and named as the
 * builder names it beside the pack on the server (hostedArchivePackKey):
 * `<packId>.contours.pmtiles`.
 */
export const clubPackExtractFileName = (packId: string, archive: HostedArchive) =>
  hostedArchivePackKey(clubMapPackFileName(packId), archive);

/** Every file pack `packId` can have in that folder: its archive and each extract. */
export const clubMapPackFileNames = (packId: string): string[] => [
  clubMapPackFileName(packId),
  ...HOSTED_ARCHIVES.map((archive) => clubPackExtractFileName(packId, archive)),
];

/**
 * What follows the pack id in each of its file names, longest first (an extract's name ends as
 * the archive's does).
 */
const PACK_FILE_ENDINGS = clubMapPackFileNames('').sort((a, b) => b.length - a.length);

/** The pack whose file (its archive or an extract) a file in that folder is, else null. */
export const clubMapPackIdOf = (fileName: string): string | null => {
  const ending = PACK_FILE_ENDINGS.find((e) => fileName.endsWith(e));
  return ending === undefined ? null : fileName.slice(0, -ending.length);
};

/** What the club's map pack is called where the phone lists what it has saved (Layers). */
export const CLUB_MAP_TITLE = APP_LABELS.clubMap;

/** A club map row's title: "Club map, Home Farm" (the property it covers). */
export const clubPackTitle = (pack: Pick<LocalClubMapPack, 'propertyName'>): string =>
  pack.propertyName ? `${CLUB_MAP_TITLE}, ${pack.propertyName}` : CLUB_MAP_TITLE;

/**
 * A club map pack saved on this phone. Its archive is found by its pack id
 * (`clubMapPackFile(packId)`), never by a saved path: iOS moves the app's container (and so its
 * documents folder) when the app is updated.
 */
export type LocalClubMapPack = {
  clubId: string;
  /** The property it covers. */
  propertyId: string;
  /** That property's name as saved here (null once the property is gone from the phone). */
  propertyName: string | null;
  /** Tile source (BASEMAPS[...].source), e.g. "usgs-topo". */
  source: string;
  packId: string;
  bounds: Bounds;
  minZoom: number;
  maxZoom: number;
  sizeBytes: number;
  /** When the club's builder made it (ISO). */
  builtAt: string;
  downloadedAt: number;
  /** Its extracts saved with it (`clubPackExtractFileName`): the contours, public land, or none. */
  extracts: ArchiveServiceId[];
};

/** How the club sync fetches map packs: where the files go, and which cloud serves them. */
export type MapPackSync = { files: MapPackFiles; env: keyof typeof WEB_DOMAINS };

/** One file of a club map pack to fetch: its name in the folder, where it is served, its size. */
export type PackFile = { name: string; url: string; sizeBytes: number };

/** Saves pack files to and removes them from the phone (expo-file-system in the app). */
export type MapPackFiles = {
  /**
   * Downloads every file of one pack (its archive and extracts); resolves once all are complete,
   * checked and in place (refused: not enough room, or a file not the archive listed), else the
   * files already here stay.
   */
  download(files: readonly PackFile[]): Promise<void>;
  /** Whether every one of these files is on the phone. */
  exists(names: readonly string[]): boolean;
  /** Removes every file of pack `packId` (clubMapPackFileNames). */
  remove(packId: string): Promise<void>;
  /** Removes every file in the folder but those of the packs `keep` (left over by a crash). */
  tidy(keep: ReadonlySet<string>): Promise<void>;
};

type ReadyPack = Extract<MapPack, { status: 'ready' }>;

type Row = {
  club_id: string;
  property_id: string;
  property_name: string | null;
  source: string;
  pack_id: string;
  bounds: string;
  min_zoom: number;
  max_zoom: number;
  size_bytes: number;
  built_at: string;
  downloaded_at: number;
  extracts: string;
};

const fromRow = (r: Row): LocalClubMapPack => ({
  clubId: r.club_id,
  propertyId: r.property_id,
  propertyName: r.property_name,
  source: r.source,
  packId: r.pack_id,
  bounds: JSON.parse(r.bounds) as Bounds,
  minZoom: r.min_zoom,
  maxZoom: r.max_zoom,
  sizeBytes: r.size_bytes,
  builtAt: r.built_at,
  downloadedAt: r.downloaded_at,
  extracts: JSON.parse(r.extracts) as ArchiveServiceId[],
});

export async function loadClubMapPacks(db: SqlDatabase): Promise<LocalClubMapPack[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT m.*, p.name AS property_name FROM club_map_packs m
     LEFT JOIN properties p ON p.id = m.property_id
     ORDER BY m.club_id, p.mesh_id IS NULL, p.mesh_id, m.source`,
  );
  return rows.map(fromRow);
}

/** Every file of a ready pack the phone saves: its archive, then each extract it lists. */
const packFilesOf = (env: keyof typeof WEB_DOMAINS, pack: ReadyPack): PackFile[] => [
  { name: clubMapPackFileName(pack.id), url: mapPackUrl(env, pack), sizeBytes: pack.sizeBytes },
  ...packExtracts(pack).map(({ archive, sizeBytes }) => ({
    name: clubPackExtractFileName(pack.id, archive),
    url: mapPackUrl(env, { s3Key: hostedArchivePackKey(pack.s3Key, archive) }),
    sizeBytes,
  })),
];

/** A pack's place on the phone: its property and tile source (one each). */
const slotOf = (pack: { propertyId?: string | undefined; source: string }) =>
  `${pack.propertyId ?? ''}|${pack.source}`;

/** The newest ready pack for each property and tile source. */
function newestReady(packs: readonly MapPack[]): ReadyPack[] {
  const bySlot = new Map<string, ReadyPack>();
  for (const pack of packs) {
    if (pack.status !== 'ready' || !pack.propertyId) continue;
    const best = bySlot.get(slotOf(pack));
    if (!best || pack.builtAt > best.builtAt) bySlot.set(slotOf(pack), pack);
  }
  return [...bySlot.values()];
}

/** Removes a pack's archive once no row on the phone (any club, any property) lists it. */
async function removeIfUnlisted(db: SqlDatabase, files: MapPackFiles, packId: string) {
  const listed = await db.getFirstAsync<{ n: number }>(
    'SELECT COUNT(*) AS n FROM club_map_packs WHERE pack_id = ?',
    packId,
  );
  if (!listed?.n) await files.remove(packId).catch(() => undefined);
}

/** Saves a downloaded pack as its property and source's one pack on the phone. */
async function savePack(db: SqlDatabase, clubId: string, pack: ReadyPack, now: number) {
  await db.runAsync(
    `INSERT INTO club_map_packs (club_id, property_id, source, pack_id, bounds, min_zoom,
       max_zoom, size_bytes, built_at, downloaded_at, extracts)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (club_id, property_id, source) DO UPDATE SET pack_id = excluded.pack_id,
       bounds = excluded.bounds, min_zoom = excluded.min_zoom, max_zoom = excluded.max_zoom,
       size_bytes = excluded.size_bytes, built_at = excluded.built_at,
       downloaded_at = excluded.downloaded_at, extracts = excluded.extracts`,
    clubId,
    pack.propertyId!,
    pack.source,
    pack.id,
    JSON.stringify(pack.bounds),
    pack.minZoom,
    pack.maxZoom,
    pack.sizeBytes,
    pack.builtAt,
    now,
    JSON.stringify(packExtracts(pack).map((e) => e.id)),
  );
}

/**
 * Removes every pack saved here whose property and tile source (its slot) the club no longer has
 * a ready pack for: a deleted property, a property's deleted pack of one basemap (its Aerial, its
 * Topo still there), or the line saved before properties.
 */
async function removeGoneSlots(
  db: SqlDatabase,
  files: MapPackFiles,
  clubId: string,
  here: readonly LocalClubMapPack[],
  ready: readonly ReadyPack[],
) {
  const slots = new Set(ready.map(slotOf));
  for (const gone of here.filter((p) => !slots.has(slotOf(p)))) {
    await db.runAsync(
      'DELETE FROM club_map_packs WHERE club_id = ? AND property_id = ? AND source = ?',
      clubId,
      gone.propertyId,
      gone.source,
    );
    await removeIfUnlisted(db, files, gone.packId);
  }
}

/**
 * Brings this phone's copy of one club's map packs up to date: downloads the newest ready pack
 * per property and source, with its extracts, when it is new, rebuilt or missing a file (a pack
 * already here under another property, the line saved before properties, is kept and moved over,
 * not fetched again), then removes the file it replaces, and every pack whose property and source
 * the club no longer has. Needs internet and a signed-in member; a pack that fails to download
 * keeps the one already on the phone and is tried again next sync.
 */
export async function syncClubMapPacks(
  db: SqlDatabase,
  api: ClubApiClient,
  files: MapPackFiles,
  env: keyof typeof WEB_DOMAINS,
  clubId: string,
  now: number,
): Promise<{ downloaded: string[]; failed: { packId: string; error: unknown }[] }> {
  const here = (await loadClubMapPacks(db)).filter((p) => p.clubId === clubId);
  const have = new Map(here.map((p) => [slotOf(p), p] as const));
  const downloaded: string[] = [];
  const failed: { packId: string; error: unknown }[] = [];
  const ready = newestReady(await api.listMapPacks(clubId));
  for (const pack of ready) {
    const old = have.get(slotOf(pack));
    // Saved here, under this property or another (the line from before properties), and its
    // archive still on the phone (a file gone missing is fetched again).
    const same = (p: LocalClubMapPack | undefined) =>
      p !== undefined && p.packId === pack.id && p.builtAt === pack.builtAt;
    const packFiles = packFilesOf(env, pack);
    const onPhone = here.some(same) && files.exists(packFiles.map((f) => f.name));
    if (same(old) && onPhone) continue;
    if (!onPhone) {
      try {
        await files.download(packFiles);
      } catch (error) {
        failed.push({ packId: pack.id, error });
        continue;
      }
    }
    await savePack(db, clubId, pack, now);
    if (old && old.packId !== pack.id) await removeIfUnlisted(db, files, old.packId);
    if (!onPhone) downloaded.push(pack.id);
  }
  await removeGoneSlots(db, files, clubId, here, ready);
  return { downloaded, failed };
}

/**
 * At startup, before any download: clears the club map pack folder of every file of a pack no row
 * lists (an archive or extract saved before its row, a half-done `.part`, a file set aside
 * mid-replace).
 */
export async function tidyClubMapPacks(db: SqlDatabase, files: MapPackFiles): Promise<void> {
  await files.tidy(new Set((await loadClubMapPacks(db)).map((p) => p.packId)));
}
