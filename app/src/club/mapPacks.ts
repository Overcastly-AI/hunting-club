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

/** A downloaded archive's file name in that folder. */
export const clubMapPackFileName = (packId: string) => `${packId}.pmtiles`;

/** What the club's map pack is called where the phone lists what it has saved (Layers). */
export const CLUB_MAP_TITLE = APP_LABELS.clubMap;

/** A club map row's title: "Club map, Home Farm" (the property it covers). */
export const clubPackTitle = (pack: Pick<LocalClubMapPack, 'propertyName'>): string =>
  pack.propertyName ? `${CLUB_MAP_TITLE}, ${pack.propertyName}` : CLUB_MAP_TITLE;

/** A club map pack saved on this phone. */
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
  /** file:// URI of the archive. */
  localUri: string;
  downloadedAt: number;
};

/** How the club sync fetches map packs: where the files go, and which cloud serves them. */
export type MapPackSync = { files: MapPackFiles; env: keyof typeof WEB_DOMAINS };

/** Saves archives to and removes them from the phone (expo-file-system in the app). */
export type MapPackFiles = {
  /** Downloads `url` as pack `packId`; resolves with the file:// URI once it is complete. */
  download(url: string, packId: string): Promise<string>;
  remove(localUri: string): Promise<void>;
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
  local_uri: string;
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
  localUri: r.local_uri,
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
  const kept = new Set<string>();
  for (const pack of ready) {
    const old = have.get(slotOf(pack));
    const same = (p: LocalClubMapPack | undefined) =>
      p !== undefined && p.packId === pack.id && p.builtAt === pack.builtAt;
    if (same(old)) continue;
    // The same archive saved here under another property (the line from before properties).
    const moved = here.find(same);
    let localUri: string;
    try {
      localUri = moved ? moved.localUri : await files.download(mapPackUrl(env, pack), pack.id);
    } catch (error) {
      failed.push({ packId: pack.id, error });
      continue;
    }
    if (moved) kept.add(moved.localUri);
    await db.runAsync(
      `INSERT INTO club_map_packs (club_id, property_id, source, pack_id, bounds, min_zoom,
         max_zoom, size_bytes, built_at, local_uri, downloaded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (club_id, property_id, source) DO UPDATE SET pack_id = excluded.pack_id,
         bounds = excluded.bounds, min_zoom = excluded.min_zoom, max_zoom = excluded.max_zoom,
         size_bytes = excluded.size_bytes, built_at = excluded.built_at,
         local_uri = excluded.local_uri, downloaded_at = excluded.downloaded_at`,
      clubId,
      pack.propertyId!,
      pack.source,
      pack.id,
      JSON.stringify(pack.bounds),
      pack.minZoom,
      pack.maxZoom,
      pack.sizeBytes,
      pack.builtAt,
      localUri,
      now,
    );
    if (old && old.localUri !== localUri) await files.remove(old.localUri).catch(() => undefined);
    if (!moved) downloaded.push(pack.id);
  }
  // Packs of a property the club no longer has (deleted, or the line saved before properties).
  const properties = new Set(ready.map((p) => p.propertyId));
  for (const gone of here.filter((p) => !properties.has(p.propertyId))) {
    await db.runAsync(
      'DELETE FROM club_map_packs WHERE club_id = ? AND property_id = ? AND source = ?',
      clubId,
      gone.propertyId,
      gone.source,
    );
    if (!kept.has(gone.localUri)) await files.remove(gone.localUri).catch(() => undefined);
  }
  return { downloaded, failed };
}
