// Upgrades that move or widen the club outbox (migrations 14, 15, 30 and 31), on SQLite.

import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { migrate } from '../migrate';
import { migrations } from '../migrations';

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
