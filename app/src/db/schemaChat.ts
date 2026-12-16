import { MAX_TEXT_CHARS } from '@huntclub/mesh';

import { CHAT_ITEM_KINDS, SEND_STATES } from '../chat/model';
import { sqlList } from './sqlList';

// The chat history tables (migrations.ts lists every version).

/**
 * The chat history table (texts, system cards and shared shapes). One row per (kind, sender,
 * message id): the mesh's de-duplication key (packet id for texts, app message id for system
 * cards and shapes). `extra` is JSON for display only (sender name, place, system event, a
 * shape's kind and points). Bodies are stored, never logged. Made by `chatHistory` and remade by
 * `chatShapes` (SQLite cannot change a CHECK in place).
 */
const chatMessagesTable = (name: string, kinds: readonly string[] = CHAT_ITEM_KINDS) => `
CREATE TABLE ${name} (
  kind TEXT NOT NULL CHECK (kind IN (${sqlList(kinds)})),
  sender INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  conversation TEXT NOT NULL,
  body TEXT NOT NULL CHECK (kind <> 'text' OR length(body) <= ${MAX_TEXT_CHARS}),
  at INTEGER NOT NULL,
  mine INTEGER NOT NULL DEFAULT 0,
  send_state TEXT CHECK (send_state IN (${sqlList(SEND_STATES)})),
  delivered_to INTEGER,
  delivered_of INTEGER,
  extra TEXT NOT NULL DEFAULT '{}',
  PRIMARY KEY (kind, sender, message_id)
);
CREATE INDEX ${name}_conversation_at ON ${name} (conversation, at);
`;

/**
 * Chat history (texts and system cards), kept across app restarts. Replaces
 * the unused `messages` table from version 1. Its kinds as they were then: `chatShapes` added
 * shapes.
 */
export const chatHistory = `
DROP INDEX messages_channel_sent_at;
DROP TABLE messages;
${chatMessagesTable(
  'chat_messages',
  CHAT_ITEM_KINDS.filter((k) => k !== 'shape'),
)}`;

/**
 * Pins, lines and areas shared in direct messages, kept with their conversation on this phone
 * only (never the club's stands, areas or property line): chat history takes the `shape` kind.
 * The table is remade with the new CHECK and its rows copied over.
 */
export const chatShapes = `
${chatMessagesTable('chat_messages_next')}
INSERT INTO chat_messages_next SELECT * FROM chat_messages;
DROP INDEX chat_messages_conversation_at;
DROP TABLE chat_messages;
ALTER TABLE chat_messages_next RENAME TO chat_messages;
DROP INDEX chat_messages_next_conversation_at;
CREATE INDEX chat_messages_conversation_at ON chat_messages (conversation, at);
`;

/**
 * Why our own text or shape last failed to send (a SendProblem from @huntclub/mesh), so a restart
 * shows the same plain-words reason and Try again. No CHECK: the mesh package may name new
 * problems, and SQLite cannot widen a CHECK in place; the app reads back only names it knows
 * (db/chatHistory.ts). A later remake of `chat_messages` with `chatMessagesTable` must add it.
 */
export const chatSendProblem = `
ALTER TABLE chat_messages ADD COLUMN send_problem TEXT;
`;

/**
 * Each conversation's read mark (chat/unread.ts): the time of its newest message when it was last
 * shown, so unread counts survive a relaunch. Every conversation saved before counts as read up to
 * its newest message, as the app then counted only what arrived while it ran.
 */
export const chatReads = `
CREATE TABLE chat_reads (
  conversation TEXT PRIMARY KEY,
  last_read_at INTEGER NOT NULL
);
INSERT INTO chat_reads (conversation, last_read_at)
  SELECT conversation, MAX(at) FROM chat_messages GROUP BY conversation;
`;
