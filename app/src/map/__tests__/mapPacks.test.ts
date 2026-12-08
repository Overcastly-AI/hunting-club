import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import {
  boundsContain,
  deleteMapPack,
  NOT_SAVED_MIN_ZOOM,
  savedAreasOf,
  viewNotSaved,
  insertMapPack,
  listMapPacks,
  updateMapPackProgress,
  type MapPack,
} from '../mapPacks';

const pack = (id: string, createdAt: number): MapPack => ({
  id,
  name: 'Home farm',
  bounds: [-77.866, 40.786, -77.854, 40.795],
  minZoom: 8,
  maxZoom: 15,
  source: 'usgs-topo',
  sizeBytes: null,
  tileCount: null,
  status: 'downloading',
  createdAt,
  downloadedAt: null,
});

describe('map pack storage', () => {
  it('stores, updates, lists newest first and deletes packs', async () => {
    const db = await createMigratedTestDatabase();
    await insertMapPack(db, pack('a', 1));
    await insertMapPack(db, pack('b', 2));

    await updateMapPackProgress(db, 'a', {
      status: 'complete',
      sizeBytes: 1_234_567,
      tileCount: 321,
      downloadedAt: 10,
    });

    const listed = await listMapPacks(db);
    expect(listed.map((p) => p.id)).toEqual(['b', 'a']);
    expect(listed[1]).toEqual({
      ...pack('a', 1),
      status: 'complete',
      sizeBytes: 1_234_567,
      tileCount: 321,
      downloadedAt: 10,
    });

    await deleteMapPack(db, 'b');
    expect((await listMapPacks(db)).map((p) => p.id)).toEqual(['a']);
  });
});

describe('what works with no signal (savedAreasOf, viewNotSaved)', () => {
  const done: MapPack = { ...pack('a', 1), status: 'complete', downloadedAt: 2 };
  const inside = { lat: 40.79, lon: -77.86 };
  const club = { source: 'usgs-imagery', bounds: [-78, 40, -77, 41] as MapPack['bounds'] };

  it('counts finished areas and the club pack of the same tiles, never one still downloading', () => {
    expect(savedAreasOf('usgs-topo', [done, pack('b', 2)])).toEqual([done.bounds]);
    expect(savedAreasOf('usgs-imagery', [done], [club])).toEqual([club.bounds]);
    expect(savedAreasOf('usgs-topo', [pack('b', 2)], [club])).toEqual([]);
  });

  it('says not saved only zoomed in to an area no saved box covers', () => {
    const saved = [done.bounds];
    expect(boundsContain(done.bounds, inside)).toBe(true);
    expect(viewNotSaved({ center: inside, zoom: NOT_SAVED_MIN_ZOOM }, saved)).toBe(false);
    const away = { lat: 41.5, lon: -77.86 };
    expect(viewNotSaved({ center: away, zoom: NOT_SAVED_MIN_ZOOM }, saved)).toBe(true);
    expect(viewNotSaved({ center: away, zoom: NOT_SAVED_MIN_ZOOM - 0.5 }, saved)).toBe(false);
  });
});
