// Upgrades that remake the chat history table (migration 37), on SQLite.

import { MAX_DATA_PAYLOAD_BYTES, MAX_TEXT_CHARS } from '@huntclub/mesh';

import { chatItemId, groupConversation, type TextItem } from '../../chat/model';
import { createMigratedTestDatabase, createTestDatabase } from '../../test-utils/nodeSqlite';
import { sqliteChatHistory } from '../chatHistory';
import { migrate } from '../migrate';
import { migrations } from '../migrations';

const insertText = `INSERT INTO chat_messages
  (kind, sender, message_id, conversation, body, at, mine, send_state, send_problem)
  VALUES ('text', 1, ?, 'group:party', ?, ?, 1, 'failed', 'too-long')`;

describe('migration 37: received texts as long as a packet carries', () => {
  it('keeps every row and its send problem, and takes a text a stock client sent at full length', async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 36));
    db.raw.prepare(insertText).run(1, 'a'.repeat(MAX_TEXT_CHARS), 5);
    // Before: a text over 200 characters was refused (and INSERT OR IGNORE dropped it silently).
    expect(() => db.raw.prepare(insertText).run(2, 'b'.repeat(MAX_TEXT_CHARS + 1), 6)).toThrow(
      /CHECK/,
    );

    await expect(migrate(db, migrations)).resolves.toBe(migrations.length);

    expect(
      db.raw.prepare('SELECT message_id, body, send_problem FROM chat_messages').all(),
    ).toEqual([{ message_id: 1, body: 'a'.repeat(MAX_TEXT_CHARS), send_problem: 'too-long' }]);
    db.raw.prepare(insertText).run(2, 'b'.repeat(MAX_DATA_PAYLOAD_BYTES), 6);
    expect(() =>
      db.raw.prepare(insertText).run(3, 'c'.repeat(MAX_DATA_PAYLOAD_BYTES + 1), 7),
    ).toThrow(/CHECK/);
    const index = db.raw
      .prepare(`SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'chat_messages'`)
      .all();
    expect(index).toContainEqual({ name: 'chat_messages_conversation_at' });
  });
});

describe('chat history after migration 37', () => {
  it('keeps a received text as long as a packet carries (a stock client’s, over our 200)', async () => {
    const history = sqliteChatHistory(await createMigratedTestDatabase());
    const long: TextItem = {
      kind: 'text',
      id: chatItemId('text', 0x2000, 11),
      from: 0x2000,
      messageId: 11,
      conversation: groupConversation('party'),
      fromName: 'Dale',
      mine: false,
      text: 'x'.repeat(MAX_DATA_PAYLOAD_BYTES),
      at: 4,
    };
    expect(long.text).toHaveLength(228);
    await history.add(long);
    expect(await history.load()).toEqual([long]);
  });
});
