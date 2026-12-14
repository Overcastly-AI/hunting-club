/**
 * Club map packs on this phone (Milestone 12; one per property from Milestone 15): the newest
 * ready PMTiles archive per property and tile source, downloaded while online and used by the
 * map offline. The files live in the app's documents folder; this table says which is which.
 */
import {
  APP_LABELS,
  type Bounds,
  type ClubApiClient,
  type MapPack,
  mapPackUrl,
  type WEB_DOMAINS,
} from '@huntclub/shared';

import type { SqlDatabase } from '../db/types';

/** The folder, in the app's documents, that holds downloaded club map pack archives. */
export const CLUB_MAP_PACK_FOLDER = 'club-map-packs';

const ARCHIVE_EXTENSION = '.pmtiles';

/** A downloaded archive's file name in that folder. */
export const clubMapPackFileName = (packId: string) => `${packId}${ARCHIVE_EXTENSION}`;

/** The pack whose archive a file in that folder is (clubMapPackFileName), else null. */
export const clubMapPackIdOf = (fileName: string): string | null =>
  fileName.endsWith(ARCHIVE_EXTENSION) ? fileName.slice(0, -ARCHIVE_EXTENSION.length) : null;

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
};

/** How the club sync fetches map packs: where the files go, and which cloud serves them. */
export type MapPackSync = { files: MapPackFiles; env: keyof typeof WEB_DOMAINS };

/** Saves archives to and removes them from the phone, by pack id (expo-file-system in the app). */
export type MapPackFiles = {
  /**
   * Downloads `url` as pack `packId`, `sizeBytes` long; resolves once it is complete and checked
   * (refused: not enough room, or not the archive listed), else the archive already here stays.
   */
  download(url: string, packId: string, sizeBytes: number): Promise<void>;
  /** Whether pack `packId`'s archive is on the phone. */
  exists(packId: string): boolean;
  remove(packId: string): Promise<void>;
  /** Removes every file in the folder but the archives of `keep` (left over by a crash). */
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
});

export async function loadClubMapPacks(db: SqlDatabase): Promise<LocalClubMapPack[]> {
  const rows = await db.getAllAsync<Row>(
    `SELECT m.*, p.name AS property_name FROM club_map_packs m
     LEFT JOIN properties p ON p.id = m.property_id
     ORDER BY m.club_id, p.mesh_id IS NULL, p.mesh_id, m.source`,
  );
  return rows.map(fromRow);
}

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
       max_zoom, size_bytes, built_at, downloaded_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (club_id, property_id, source) DO UPDATE SET pack_id = excluded.pack_id,
       bounds = excluded.bounds, min_zoom = excluded.min_zoom, max_zoom = excluded.max_zoom,
       size_bytes = excluded.size_bytes, built_at = excluded.built_at,
       downloaded_at = excluded.downloaded_at`,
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
  );
}

/**
 * Removes the packs of a property the club no longer has (deleted, or the line saved before
 * properties).
 */
async function removeGoneProperties(
  db: SqlDatabase,
  files: MapPackFiles,
  clubId: string,
  here: readonly LocalClubMapPack[],
  ready: readonly ReadyPack[],
) {
  const properties = new Set(ready.map((p) => p.propertyId));
  for (const gone of here.filter((p) => !properties.has(p.propertyId))) {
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
 * per property and source when it is new or rebuilt (a file already here under another property,
 * the line saved before properties, is kept and moved over, not fetched again), then removes the
 * file it replaces, and every pack of a property the club no longer has. Needs internet and a
 * signed-in member; a pack that fails to download keeps the one already on the phone and is tried
 * again next sync.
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
    const onPhone = here.some(same) && files.exists(pack.id);
    if (same(old) && onPhone) continue;
    if (!onPhone) {
      try {
        await files.download(mapPackUrl(env, pack), pack.id, pack.sizeBytes);
      } catch (error) {
        failed.push({ packId: pack.id, error });
        continue;
      }
    }
    await savePack(db, clubId, pack, now);
    if (old && old.packId !== pack.id) await removeIfUnlisted(db, files, old.packId);
    if (!onPhone) downloaded.push(pack.id);
  }
  await removeGoneProperties(db, files, clubId, here, ready);
  return { downloaded, failed };
}

/**
 * At startup, before any download: clears the club map pack folder of every file no row lists
 * (an archive saved before its row, a half-done `.part`, an archive set aside mid-replace).
 */
export async function tidyClubMapPacks(db: SqlDatabase, files: MapPackFiles): Promise<void> {
  await files.tidy(new Set((await loadClubMapPacks(db)).map((p) => p.packId)));
}
