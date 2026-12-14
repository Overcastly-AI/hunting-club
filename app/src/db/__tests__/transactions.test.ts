import { groupConversation } from '../../chat/model';
import { markClubLeft } from '../../club/store';
import { incomingText } from '../../test-utils/chatFixtures';
import { NOW } from '../../test-utils/mapFixtures';
import { createMigratedTestDatabase, createTestDatabase } from '../../test-utils/nodeSqlite';
import { SAFETY_SNAPSHOT } from '../../test-utils/safetyFixtures';
import { sqliteChatHistory } from '../chatHistory';
import { migrate } from '../migrate';
import { migrations } from '../migrations';
import { sqliteSafetyStore } from '../safetyStore';
import type { SqlStatements } from '../types';

type TestDatabase = ReturnType<typeof createTestDatabase>;

/** A club this phone's account is an admin of, with one member on its roster. */
function seedClub(db: TestDatabase): void {
  db.raw.exec(`
    INSERT INTO groups (id, kind, name, my_role, entitlement_token, updated_at)
      VALUES ('c', 'club', 'Oak', 'admin', 'token', 1);
    INSERT INTO members (group_id, user_id, display_name, initials, role, updated_at)
      VALUES ('c', 'u', 'Dale B.', 'DB', 'member', 1);
  `);
}

/**
 * The phone taken off a club's roster (a transaction) while a party text arrives (another),
 * started together as they are in the app: neither waits for the other.
 */
function leaveClubWhileATextArrives(db: TestDatabase) {
  return Promise.allSettled([
    markClubLeft(db, 'c'),
    sqliteChatHistory(db).add(incomingText(groupConversation('party'), 1, NOW)),
  ]);
}

/**
 * A club sync's transaction, held open: it has renamed the club and waits until the test ends it
 * (`commit`, or `fail` to roll it back). `writing` resolves once the rename is in.
 */
function openSync(db: TestDatabase) {
  let end!: (ok: boolean) => void;
  const ended = new Promise<boolean>((resolve) => (end = resolve));
  let renamed!: () => void;
  const writing = new Promise<void>((resolve) => (renamed = resolve));
  const done = db.withTransactionAsync(async (tx) => {
    await tx.runAsync(`UPDATE groups SET name = 'Renamed' WHERE id = 'c'`);
    renamed();
    if (!(await ended)) throw new Error('sync failed');
  });
  return { writing, done, commit: () => end(true), fail: () => end(false) };
}

/** The safety state saved while a club sync is open, then the sync rolled back. */
async function saveSafetyDuringFailedSync(db: TestDatabase) {
  const sync = openSync(db);
  await sync.writing;
  const saved = sqliteSafetyStore(db).save(SAFETY_SNAPSHOT);
  sync.fail();
  await expect(sync.done).rejects.toThrow('sync failed');
  await saved;
}

const clubName = (db: TestDatabase) =>
  db.raw.prepare(`SELECT name FROM groups WHERE id = 'c'`).get();
const savedSafety = (db: TestDatabase) => sqliteSafetyStore(db).load();
const clubRole = (db: TestDatabase) =>
  db.raw.prepare(`SELECT my_role, entitlement_token FROM groups WHERE id = 'c'`).get();
const rosterSize = (db: TestDatabase) =>
  (db.raw.prepare('SELECT COUNT(*) AS n FROM members').get() as { n: number }).n;
const savedTexts = (db: TestDatabase) =>
  (db.raw.prepare('SELECT COUNT(*) AS n FROM chat_messages').get() as { n: number }).n;

describe('transactions on the app database', () => {
  it('without taking turns (expo-sqlite as is), a second transaction ends the first part-way', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    seedClub(db);

    const [left, text] = await leaveClubWhileATextArrives(db);

    // Both fail, the text is lost, and the club is half left: its roster went, its role stayed.
    expect(left.status).toBe('rejected');
    expect(text.status).toBe('rejected');
    expect(savedTexts(db)).toBe(0);
    expect(clubRole(db)).toEqual({ my_role: 'admin', entitlement_token: 'token' });
    expect(rosterSize(db)).toBe(0);
  });

  it('as the app opens it, a transaction started during another waits its turn, and both land', async () => {
    const db = await createMigratedTestDatabase();
    seedClub(db);

    const results = await leaveClubWhileATextArrives(db);

    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
    expect(clubRole(db)).toEqual({ my_role: null, entitlement_token: null });
    expect(rosterSize(db)).toBe(0);
    expect(savedTexts(db)).toBe(1);
  });

  it('a failed transaction rolls back only its own writes, and the next one still runs', async () => {
    const db = await createMigratedTestDatabase();
    seedClub(db);

    const [failed, text] = await Promise.allSettled([
      db.withTransactionAsync(async (tx) => {
        await tx.runAsync(`UPDATE groups SET name = 'Renamed' WHERE id = 'c'`);
        await tx.runAsync('INSERT INTO missing_table VALUES (1)');
      }),
      sqliteChatHistory(db).add(incomingText(groupConversation('party'), 1, NOW)),
    ]);

    expect(failed.status).toBe('rejected');
    expect(text.status).toBe('fulfilled');
    expect(clubName(db)).toEqual({ name: 'Oak' });
    expect(savedTexts(db)).toBe(1);
  });
});

describe('transactions on the app database', () => {
  it('without taking turns (expo-sqlite as is), a plain write joins an open transaction and is lost with it', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations);
    seedClub(db);

    await saveSafetyDuringFailedSync(db);

    expect(await savedSafety(db)).toBeNull();
  });

  it('as the app opens it, a plain write made while a transaction is open waits, and survives its rollback', async () => {
    const db = await createMigratedTestDatabase();
    seedClub(db);

    await saveSafetyDuringFailedSync(db);

    expect(await savedSafety(db)).toEqual(SAFETY_SNAPSHOT);
    expect(clubName(db)).toEqual({ name: 'Oak' });
  });

  it("a transaction body's writes commit with it", async () => {
    const db = await createMigratedTestDatabase();
    seedClub(db);

    const sync = openSync(db);
    await sync.writing;
    const read = db.getFirstAsync<{ name: string }>(`SELECT name FROM groups WHERE id = 'c'`);
    sync.commit();
    await sync.done;

    expect(clubName(db)).toEqual({ name: 'Renamed' });
    // A read waits its turn too: it sees the transaction committed, never part-way.
    expect(await read).toEqual({ name: 'Renamed' });
  });
});

describe('transactions on the app database', () => {
  it('a transaction body cannot write once its transaction has ended', async () => {
    const db = await createMigratedTestDatabase();
    seedClub(db);
    let leaked: SqlStatements | undefined;

    await db.withTransactionAsync(async (tx) => {
      leaked = tx;
    });

    await expect(
      leaked?.runAsync(`UPDATE groups SET name = 'Late' WHERE id = 'c'`),
    ).rejects.toThrow('This transaction has ended');
    expect(clubName(db)).toEqual({ name: 'Oak' });
  });
});
