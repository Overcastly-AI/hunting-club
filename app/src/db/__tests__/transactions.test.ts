import { groupConversation } from '../../chat/model';
import { markClubLeft } from '../../club/store';
import { incomingText } from '../../test-utils/chatFixtures';
import { NOW } from '../../test-utils/mapFixtures';
import { createMigratedTestDatabase, createTestDatabase } from '../../test-utils/nodeSqlite';
import { sqliteChatHistory } from '../chatHistory';
import { migrate } from '../migrate';
import { migrations } from '../migrations';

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
      db.withTransactionAsync(async () => {
        await db.runAsync(`UPDATE groups SET name = 'Renamed' WHERE id = 'c'`);
        await db.runAsync('INSERT INTO missing_table VALUES (1)');
      }),
      sqliteChatHistory(db).add(incomingText(groupConversation('party'), 1, NOW)),
    ]);

    expect(failed.status).toBe('rejected');
    expect(text.status).toBe('fulfilled');
    expect(db.raw.prepare(`SELECT name FROM groups WHERE id = 'c'`).get()).toEqual({
      name: 'Oak',
    });
    expect(savedTexts(db)).toBe(1);
  });
});
