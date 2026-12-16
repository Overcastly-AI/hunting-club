// Upgrades of the map and club map tables (migrations 2, 19, 25, 26, 29 and 34), on SQLite.

import { TILE_SERVICES } from '@huntclub/shared';

import { createMigratedTestDatabase, createTestDatabase } from '../../test-utils/nodeSqlite';
import { migrate } from '../migrate';
import { migrations } from '../migrations';

describe('migration 2: map pack downloads', () => {
  const v1 = migrations.slice(0, 1);

  it('upgrades a version 1 database and keeps existing map packs', async () => {
    const db = createTestDatabase();
    await migrate(db, v1);
    db.raw
      .prepare(
        `INSERT INTO map_packs (id, bounds, min_zoom, max_zoom, source) VALUES ('p1', '[0,0,1,1]', 8, 15, 'usgs-topo')`,
      )
      .run();

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    const row = db.raw.prepare(`SELECT * FROM map_packs WHERE id = 'p1'`).get();
    expect(row).toEqual(
      expect.objectContaining({
        source: 'usgs-topo',
        name: 'Downloaded area',
        status: 'complete',
        tile_count: null,
        created_at: 0,
      }),
    );
  });

  it('accepts only known download statuses', async () => {
    const db = await createMigratedTestDatabase();
    const insert = db.raw.prepare(
      `INSERT INTO map_packs (id, bounds, min_zoom, max_zoom, source, status) VALUES (?, '[0,0,1,1]', 8, 15, 'usgs-topo', ?)`,
    );
    insert.run('a', 'downloading');
    insert.run('b', 'failed');
    expect(() => insert.run('c', 'paused')).toThrow(/CHECK/);
  });
});

/**
 * Before migration 25: a club with a saved line (and its map pack and edit waiting), and one with
 * none. Returns the line.
 */
function seedClubLine(db: ReturnType<typeof createTestDatabase>): string {
  const line = '{"type":"Polygon","coordinates":[[[-90,40],[-89.99,40],[-90,40.01],[-90,40]]]}';
  db.raw
    .prepare(
      `INSERT INTO groups (id, kind, name, boundary, updated_at) VALUES ('c', 'club', 'Oak', ?, 3)`,
    )
    .run(line);
  db.raw
    .prepare(`INSERT INTO groups (id, kind, name, updated_at) VALUES ('d', 'club', 'Bare', 3)`)
    .run();
  db.raw
    .prepare(
      `INSERT INTO club_map_packs (club_id, source, pack_id, bounds, min_zoom, max_zoom,
         size_bytes, built_at, local_uri, downloaded_at)
       VALUES ('c', 'usgs-topo', 'p', '[0,0,1,1]', 8, 15, 10, 'b', 'file:///p', 4)`,
    )
    .run();
  db.raw
    .prepare(
      `INSERT INTO pending_club_sync (key, kind, club_id, payload, queued_at)
       VALUES ('line:c', 'propertyLine', 'c', '{}', 5)`,
    )
    .run();
  return line;
}

describe('migration 25: club properties', () => {
  it('makes a club’s saved line its property, keeps its packs and edits, and takes property edits', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 24));
    const line = seedClubLine(db);

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    expect(db.raw.prepare('SELECT * FROM properties').all()).toEqual([
      {
        id: 'line:c',
        club_id: 'c',
        mesh_id: null,
        name: 'Oak',
        boundary: line,
        acreage: null,
        active: 1,
        updated_at: 3,
      },
    ]);
    expect(db.raw.prepare('SELECT property_id, pack_id FROM club_map_packs').all()).toEqual([
      { property_id: 'line:c', pack_id: 'p' },
    ]);
    expect(db.raw.prepare('SELECT key, kind FROM pending_club_sync').all()).toEqual([
      { key: 'line:c', kind: 'propertyLine' },
    ]);
    db.raw
      .prepare(
        `INSERT INTO pending_club_sync (key, kind, payload, queued_at) VALUES ('property:c:p', 'property', '{}', 8)`,
      )
      .run();
  });
});

/** Before migration 26: a club's area, an area edit and a stand edit waiting, and a refused area edit. */
function seedClubAreas(db: ReturnType<typeof createTestDatabase>): void {
  db.raw
    .prepare(`INSERT INTO groups (id, kind, name, updated_at) VALUES ('c', 'club', 'Oak', 3)`)
    .run();
  const box = '{"type":"Polygon","coordinates":[[[-90,40],[-89.99,40],[-90,40.01],[-90,40]]]}';
  db.raw
    .prepare(
      `INSERT INTO areas (id, club_id, mesh_id, name, boundary, active, updated_at)
       VALUES ('a', 'c', 4, 'North 40', ?, 1, 3)`,
    )
    .run(box);
  db.raw
    .prepare(
      `INSERT INTO pending_club_sync (key, kind, club_id, payload, revision, queued_at)
       VALUES ('area:c:a', 'area', 'c', '{"areaId":"a"}', 2, 5),
              ('stand:c:s', 'stand', 'c', '{}', 1, 6)`,
    )
    .run();
  db.raw
    .prepare(
      `INSERT INTO refused_club_edits (key, kind, club_id, name, code, message, refused_at)
       VALUES ('area:c:b', 'area', 'c', 'Creek', 'invalid', 'no', 7)`,
    )
    .run();
}

describe('migration 26: club zones', () => {
  it('makes areas zones of no property yet, keeps every edit waiting as a zone edit, and renames the columns', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 25));
    seedClubAreas(db);

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    expect(db.raw.prepare('SELECT id, mesh_id, name, property_id FROM zones').all()).toEqual([
      { id: 'a', mesh_id: 4, name: 'North 40', property_id: null },
    ]);
    expect(
      db.raw.prepare('SELECT key, kind, payload, revision FROM pending_club_sync').all(),
    ).toEqual([
      { key: 'zone:c:a', kind: 'zone', payload: '{"zoneId":"a"}', revision: 2 },
      { key: 'stand:c:s', kind: 'stand', payload: '{}', revision: 1 },
    ]);
    expect(db.raw.prepare('SELECT key, kind FROM refused_club_edits').all()).toEqual([
      { key: 'zone:c:b', kind: 'zone' },
    ]);
    const columns = (table: string) =>
      (db.raw.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map(
        (c) => c.name,
      );
    expect(columns('stands')).toContain('zone_id');
    expect(columns('check_ins')).toContain('zone_id');
    expect(columns('harvests')).toEqual(expect.arrayContaining(['zone_id', 'zone_mesh_id']));
    expect(() =>
      db.raw
        .prepare(
          `INSERT INTO pending_club_sync (key, kind, payload, queued_at) VALUES ('area:c:x', 'area', '{}', 1)`,
        )
        .run(),
    ).toThrow(/CHECK/);
  });
});

describe('migration 19: chat shared shapes', () => {
  const insert = (db: ReturnType<typeof createTestDatabase>, kind: string, id: number) =>
    db.raw
      .prepare(
        `INSERT INTO chat_messages (kind, sender, message_id, conversation, body, at)
         VALUES (?, 1, ?, 'direct:2', 'Drag out this way', ?)`,
      )
      .run(kind, id, id);

  it('keeps the chat history and takes shapes', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 18));
    insert(db, 'text', 1);
    expect(() => insert(db, 'shape', 2)).toThrow(/CHECK/);

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    insert(db, 'shape', 2);
    const rows = db.raw.prepare(`SELECT kind, message_id FROM chat_messages ORDER BY at`).all();
    expect(rows).toEqual([
      { kind: 'text', message_id: 1 },
      { kind: 'shape', message_id: 2 },
    ]);
    expect(() => insert(db, 'shape', 2)).toThrow(/UNIQUE|PRIMARY/);
    expect(() => insert(db, 'drawing', 3)).toThrow(/CHECK/);
    const index = db.raw
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'chat_messages'`)
      .all();
    expect(index).toContainEqual({ name: 'chat_messages_conversation_at' });
  });
});

describe('migration 29: club map packs by pack id', () => {
  it('keeps every saved pack, and forgets the path saved with it (iOS moves it on an update)', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 28));
    db.raw
      .prepare(
        `INSERT INTO club_map_packs (club_id, property_id, source, pack_id, bounds, min_zoom,
           max_zoom, size_bytes, built_at, local_uri, downloaded_at)
         VALUES ('c', 'p', 'usgs-topo', 'pack-1', '[0,0,1,1]', 8, 15, 10, 'b',
           'file:///var/mobile/Containers/Data/Application/OLD-UUID/Documents/club-map-packs/pack-1.pmtiles', 4)`,
      )
      .run();

    await expect(migrate(db, migrations.slice(0, 29))).resolves.toBe(29);

    expect(db.raw.prepare('SELECT * FROM club_map_packs').all()).toEqual([
      {
        club_id: 'c',
        property_id: 'p',
        source: 'usgs-topo',
        pack_id: 'pack-1',
        bounds: '[0,0,1,1]',
        min_zoom: 8,
        max_zoom: 15,
        size_bytes: 10,
        built_at: 'b',
        downloaded_at: 4,
      },
    ]);
  });
});

describe('migration 34: saved vectors by stable tiles', () => {
  it('marks failed (for Retry) only the areas whose vectors were saved under a weekly build', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 33));
    const insert = db.raw.prepare(
      `INSERT INTO map_packs (id, bounds, min_zoom, max_zoom, source, status) VALUES (?, '[0,0,1,1]', 8, 14, ?, 'complete')`,
    );
    insert.run('vectors', TILE_SERVICES.vectors.source);
    insert.run('aerial', TILE_SERVICES.aerial.source);

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    expect(db.raw.prepare('SELECT id, status FROM map_packs ORDER BY id').all()).toEqual([
      { id: 'aerial', status: 'complete' },
      { id: 'vectors', status: 'failed' },
    ]);
  });
});

describe('migration 35: club map pack extracts', () => {
  it('keeps every saved pack, listing no extracts until the next sync saves them', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 34));
    db.raw
      .prepare(
        `INSERT INTO club_map_packs (club_id, property_id, source, pack_id, bounds, min_zoom,
           max_zoom, size_bytes, built_at, downloaded_at)
         VALUES ('c', 'p', 'usgs-topo', 'pack-1', '[0,0,1,1]', 8, 15, 10, 'b', 4)`,
      )
      .run();

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    expect(db.raw.prepare('SELECT pack_id, extracts FROM club_map_packs').all()).toEqual([
      { pack_id: 'pack-1', extracts: '[]' },
    ]);
  });
});
