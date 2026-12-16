import type { ConversationKey } from '../chat/model';
import type { ChatReads } from '../chat/unread';
import type { SqlDatabase } from './types';

/** chat/unread.ts's read marks on the phone (migration 36: one row per conversation). */
export function sqliteChatReads(db: SqlDatabase): ChatReads {
  return {
    async load() {
      const rows = await db.getAllAsync<{ conversation: ConversationKey; last_read_at: number }>(
        'SELECT conversation, last_read_at FROM chat_reads',
      );
      return new Map(rows.map((row) => [row.conversation, row.last_read_at]));
    },
    async save(conversation, lastReadAt) {
      // Never back: two quick saves can land in either order.
      await db.runAsync(
        `INSERT INTO chat_reads (conversation, last_read_at) VALUES (?, ?)
         ON CONFLICT (conversation) DO UPDATE
         SET last_read_at = MAX(last_read_at, excluded.last_read_at)`,
        conversation,
        lastReadAt,
      );
    },
  };
}
