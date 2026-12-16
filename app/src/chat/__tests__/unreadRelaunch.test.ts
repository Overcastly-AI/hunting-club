// Unread counts survive a relaunch: each conversation's read mark is kept on the phone (SQLite),
// and saved history newer than it counts again. Migration 36 marks what was saved before as read.

import { sqliteChatHistory } from '../../db/chatHistory';
import { sqliteChatReads } from '../../db/chatReads';
import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { CHAT_DALE, incomingText } from '../../test-utils/chatFixtures';
import { fakeAway } from '../../test-utils/fakeAway';
import { createMigratedTestDatabase, createTestDatabase } from '../../test-utils/nodeSqlite';
import { persistChat } from '../history';
import { createChatStore, directConversation, groupConversation } from '../model';
import { createUnreadStore } from '../unread';

const CLUB = groupConversation('club');
const DALE = directConversation(CHAT_DALE);

/** Lets the phone's reads and writes finish. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/** One app run on `db`: chat history and the read marks loaded and kept, the app in front. */
async function appRun(db: Awaited<ReturnType<typeof createMigratedTestDatabase>>) {
  const chat = createChatStore();
  const unread = createUnreadStore(chat, fakeAway(false));
  const stops = [persistChat(chat, sqliteChatHistory(db)), unread.keep(sqliteChatReads(db))];
  await settled();
  const close = () => {
    stops.forEach((stop) => stop());
    unread.dispose();
  };
  return { chat, unread, close };
}

describe('unread after a relaunch', () => {
  it('counts what was not shown, and nothing that was', async () => {
    const db = await createMigratedTestDatabase();
    const first = await appRun(db);
    first.chat.add(incomingText(DALE, 1, 100));
    first.chat.add(incomingText(CLUB, 2, 200));
    first.unread.view(CLUB);
    first.unread.view(null);
    first.chat.add(incomingText(CLUB, 3, 300));
    first.chat.add(incomingText(CLUB, 4, 400));
    expect(first.unread.total()).toBe(3);
    await settled();
    first.close();

    const next = await appRun(db);
    expect(next.unread.list()).toEqual([
      { conversation: DALE, count: 1, firstId: incomingText(DALE, 1, 100).id, firstAt: 100 },
      { conversation: CLUB, count: 2, firstId: incomingText(CLUB, 3, 300).id, firstAt: 300 },
    ]);
    expect(next.unread.total()).toBe(3);

    // Shown now: read for good.
    next.unread.view(DALE);
    next.unread.view(CLUB);
    await settled();
    next.close();
    const third = await appRun(db);
    expect(third.unread.total()).toBe(0);
    third.close();
  });

  it('never moves a mark back, and a phone that cannot read the marks counts this run only', async () => {
    const db = await createMigratedTestDatabase();
    const reads = sqliteChatReads(db);
    await reads.save(CLUB, 500);
    await reads.save(CLUB, 300);
    expect(await reads.load()).toEqual(new Map([[CLUB, 500]]));

    const chat = createChatStore();
    const unread = createUnreadStore(chat, fakeAway(false));
    chat.hydrate([incomingText(DALE, 1, 100)]);
    unread.keep({ load: () => Promise.reject(new Error('locked')), save: reads.save });
    await settled();
    expect(unread.total()).toBe(0);
    chat.add(incomingText(DALE, 2, 50)); // heard now, with an older time: still unread
    expect(unread.count(DALE)).toBe(1);
    unread.dispose();
  });
});

describe('migration 36: chat read marks', () => {
  it('marks every saved conversation read up to its newest message', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 35));
    const insert = db.raw.prepare(
      `INSERT INTO chat_messages (kind, sender, message_id, conversation, body, at)
       VALUES ('text', ?, ?, ?, 'Seeing deer', ?)`,
    );
    insert.run(CHAT_DALE, 1, DALE, 100);
    insert.run(CHAT_DALE, 2, DALE, 250);
    insert.run(CHAT_DALE, 3, CLUB, 180);

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    expect(await sqliteChatReads(db).load()).toEqual(
      new Map([
        [DALE, 250],
        [CLUB, 180],
      ]),
    );
    // History from before the update is not suddenly unread.
    const run = await appRun(db);
    expect(run.unread.total()).toBe(0);
    run.chat.add(incomingText(DALE, 4, 300));
    expect(run.unread.count(DALE)).toBe(1);
    run.close();
  });
});
