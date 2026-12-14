import { MAX_TEXT_CHARS } from '@huntclub/mesh';

import { createMigratedTestDatabase, createTestDatabase } from '../../test-utils/nodeSqlite';
import { assertMigrationsOrdered, getSchemaVersion, migrate } from '../migrate';
import { migrations } from '../migrations';
import type { Migration } from '../types';

const EXPECTED_TABLES = [
  'app_state',
  'chat_messages',
  'check_ins',
  'club_map_packs',
  'groups',
  'harvests',
  'help_requests',
  'map_layer_choices',
  'map_packs',
  'members',
  'paired_radio',
  'party',
  'pending_club_sync',
  'positions',
  'properties',
  'radios',
  'refused_club_edits',
  'safety_state',
  'stands',
  'zones',
];

function tableNames(db: ReturnType<typeof createTestDatabase>): string[] {
  const rows = db.raw
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all() as { name: string }[];
  return rows.map((row) => row.name);
}

describe('migrate', () => {
  it('creates every local table from the spec and sets the schema version', async () => {
    const db = createTestDatabase();
    expect(await getSchemaVersion(db)).toBe(0);

    const version = await migrate(db, migrations);

    expect(version).toBe(migrations.length);
    expect(tableNames(db)).toEqual(EXPECTED_TABLES);
  });

  it('is idempotent when run again', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);
    expect(tableNames(db)).toEqual(EXPECTED_TABLES);
  });

  it('applies only migrations newer than the current version', async () => {
    const db = createTestDatabase();
    const first: Migration = { version: 1, name: 'one', sql: 'CREATE TABLE a (id INTEGER);' };
    const second: Migration = { version: 2, name: 'two', sql: 'CREATE TABLE b (id INTEGER);' };

    await migrate(db, [first]);
    await expect(migrate(db, [first, second])).resolves.toBe(2);
    expect(tableNames(db)).toEqual(['a', 'b']);
  });

  it('rolls back a failing migration and keeps the previous version', async () => {
    const db = createTestDatabase();
    const good: Migration = { version: 1, name: 'good', sql: 'CREATE TABLE a (id INTEGER);' };
    const bad: Migration = {
      version: 2,
      name: 'bad',
      sql: 'CREATE TABLE b (id INTEGER); INSERT INTO missing_table VALUES (1);',
    };

    await expect(migrate(db, [good, bad])).rejects.toThrow();
    expect(await getSchemaVersion(db)).toBe(1);
    expect(tableNames(db)).toEqual(['a']);
  });

  it('refuses a database newer than the app', async () => {
    const db = createTestDatabase();
    await db.execAsync('PRAGMA user_version = 99');
    await expect(migrate(db, migrations)).rejects.toThrow(/newer than this app supports/);
  });
});

describe('migrate', () => {
  it('rejects migrations with gaps or out of order', () => {
    expect(() =>
      assertMigrationsOrdered([
        { version: 1, name: 'one', sql: '' },
        { version: 3, name: 'three', sql: '' },
      ]),
    ).toThrow(/expected 2/);
  });
});

describe('initial schema constraints', () => {
  it('allows only one open check-in per member', async () => {
    const db = await createMigratedTestDatabase();
    const insert = db.raw.prepare(
      `INSERT INTO check_ins (id, member_id, mode, checked_in_at, checked_out_at, updated_at)
       VALUES (?, 'm1', 'moving', 1, ?, 1)`,
    );
    insert.run('c1', 2); // closed
    insert.run('c2', null); // open
    expect(() => insert.run('c3', null)).toThrow(/UNIQUE/);
  });

  it('limits chat text bodies to the mesh text limit', async () => {
    const db = await createMigratedTestDatabase();
    const insert = db.raw.prepare(
      `INSERT INTO chat_messages (kind, sender, message_id, conversation, body, at)
       VALUES ('text', 1, ?, 'group:party', ?, 1)`,
    );
    insert.run(1, 'a'.repeat(MAX_TEXT_CHARS));
    expect(() => insert.run(2, 'a'.repeat(MAX_TEXT_CHARS + 1))).toThrow(/CHECK/);
    expect(() => insert.run(1, 'again')).toThrow(/UNIQUE|PRIMARY/); // (sender, message id) de-dup
  });

  it('keeps harvests private by default', async () => {
    const db = await createMigratedTestDatabase();
    db.raw
      .prepare(
        `INSERT INTO harvests (id, member_id, species, harvested_at, updated_at)
         VALUES ('h1', 'm1', 'deer', 1, 1)`,
      )
      .run();
    const row = db.raw.prepare(`SELECT shared_with FROM harvests WHERE id = 'h1'`).get();
    expect(row).toEqual(expect.objectContaining({ shared_with: 'none' }));
  });

  it('accepts only the check-in modes from the spec', async () => {
    const db = await createMigratedTestDatabase();
    const insert = db.raw.prepare(
      `INSERT INTO check_ins (id, member_id, mode, checked_in_at, updated_at)
       VALUES (?, ?, ?, 1, 1)`,
    );
    for (const [i, mode] of ['stand', 'area', 'spot', 'moving'].entries()) {
      insert.run(`c${i}`, `m${i}`, mode);
    }
    expect(() => insert.run('bad', 'm9', 'driving')).toThrow(/CHECK/);
  });
});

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

describe('migration 14: the club outbox', () => {
  it('moves a name still waiting into the outbox, and gives clubs a property line', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 13));
    db.raw
      .prepare(
        `INSERT INTO pending_name_sync (id, display_name, initials, queued_at) VALUES (1, 'Jake Smith', 'JS', 5)`,
      )
      .run();

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    const row = db.raw.prepare('SELECT key, kind, payload, queued_at FROM pending_club_sync').get();
    expect(row).toEqual(expect.objectContaining({ key: 'name', kind: 'name', queued_at: 5 }));
    expect(JSON.parse((row as { payload: string }).payload)).toEqual({
      displayName: 'Jake Smith',
      initials: 'JS',
    });
    db.raw
      .prepare(
        `INSERT INTO groups (id, kind, name, boundary, updated_at) VALUES ('c', 'club', 'C', '{}', 1)`,
      )
      .run();
    expect(() =>
      db.raw
        .prepare(
          `INSERT INTO pending_club_sync (key, kind, payload, queued_at) VALUES ('x', 'nope', '{}', 1)`,
        )
        .run(),
    ).toThrow(/CHECK/);
  });
});

describe('migration 15: area edits in the club outbox', () => {
  it('keeps every edit waiting, and takes area edits (zone edits since migration 26)', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 14));
    db.raw
      .prepare(
        `INSERT INTO pending_club_sync (key, kind, club_id, payload, revision, queued_at)
         VALUES ('stand:c:s', 'stand', 'c', '{"create":true}', 3, 7)`,
      )
      .run();

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    expect(db.raw.prepare('SELECT * FROM pending_club_sync').all()).toEqual([
      {
        key: 'stand:c:s',
        kind: 'stand',
        club_id: 'c',
        payload: '{"create":true}',
        revision: 3,
        queued_at: 7,
        // No club `c` synced here: no account known (version 33), kept but never sent.
        owner_user_id: null,
      },
    ]);
    db.raw
      .prepare(
        `INSERT INTO pending_club_sync (key, kind, payload, queued_at) VALUES ('zone:c:a', 'zone', '{}', 8)`,
      )
      .run();
    expect(() =>
      db.raw
        .prepare(
          `INSERT INTO pending_club_sync (key, kind, payload, queued_at) VALUES ('x', 'nope', '{}', 1)`,
        )
        .run(),
    ).toThrow(/CHECK/);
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

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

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

describe('migration 30: club details edits in the club outbox', () => {
  it('keeps every edit waiting, and takes club details edits', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 29));
    const insert = (key: string, kind: string) =>
      db.raw
        .prepare(
          `INSERT INTO pending_club_sync (key, kind, club_id, payload, queued_at)
           VALUES (?, ?, 'c', '{}', 7)`,
        )
        .run(key, kind);
    insert('stand:c:s', 'stand');

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    insert('club:c', 'club');
    const rows = db.raw.prepare('SELECT key, kind FROM pending_club_sync ORDER BY key').all();
    expect(rows).toEqual([
      { key: 'club:c', kind: 'club' },
      { key: 'stand:c:s', kind: 'stand' },
    ]);
    expect(() => insert('x', 'nope')).toThrow(/CHECK/);
  });
});

describe('migration 31: harvest uploads', () => {
  it('keeps every edit and harvest, takes harvest uploads, and records where each upload is', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 30));
    db.raw
      .prepare(
        `INSERT INTO pending_club_sync (key, kind, club_id, payload, queued_at)
         VALUES ('stand:c:s', 'stand', 'c', '{}', 7)`,
      )
      .run();
    db.raw
      .prepare(
        `INSERT INTO harvests (id, member_id, species, shared_with, harvested_at, updated_at)
         VALUES ('h1', 'self', 'Deer', 'club', 1, 1)`,
      )
      .run();

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    db.raw
      .prepare(
        `INSERT INTO pending_club_sync (key, kind, club_id, payload, queued_at)
         VALUES ('harvest:c:h1', 'harvest', 'c', '{}', 8)`,
      )
      .run();
    const rows = db.raw.prepare('SELECT key, kind FROM pending_club_sync ORDER BY key').all();
    expect(rows).toEqual([
      { key: 'harvest:c:h1', kind: 'harvest' },
      { key: 'stand:c:s', kind: 'stand' },
    ]);
    // A harvest shared before uploads has none (it went over the radio only).
    expect(db.raw.prepare('SELECT club_upload FROM harvests').all()).toEqual([
      { club_upload: null },
    ]);
    const setUpload = (value: string) =>
      db.raw.prepare('UPDATE harvests SET club_upload = ?').run(value);
    expect(() => setUpload('uploaded')).not.toThrow();
    expect(() => setUpload('nope')).toThrow(/CHECK/);
  });
});
