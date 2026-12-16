import { MAX_DATA_PAYLOAD_BYTES, MAX_TEXT_CHARS } from '@huntclub/mesh';

import { CHAT_ITEM_KINDS, SEND_STATES } from '../chat/model';
import { sqlList } from './sqlList';

// The chat history tables (migrations.ts lists every version).

/** How a version of the chat table was made (each migration keeps the one it made). */
interface ChatTableVersion {
  /** The kinds of row it takes. */
  kinds: readonly string[];
  /** The longest text body it takes, in characters. */
  textMax: number;
  /** It has `send_problem` (chatSendProblem), last, as that migration added it. */
  sendProblem: boolean;
}

/**
 * The chat history table (texts, system cards and shared shapes). One row per (kind, sender,
 * message id): the mesh's de-duplication key (packet id for texts, app message id for system
 * cards and shapes). `extra` is JSON for display only (sender name, place, system event, a
 * shape's kind and points). Bodies are stored, never logged. Made by `chatHistory` and remade by
 * `chatShapes` and `chatReceivedTextLength` (SQLite cannot change a CHECK in place).
 */
const chatMessagesTable = (name: string, version: ChatTableVersion) => `
CREATE TABLE ${name} (
  kind TEXT NOT NULL CHECK (kind IN (${sqlList(version.kinds)})),
  sender INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  conversation TEXT NOT NULL,
  body TEXT NOT NULL CHECK (kind <> 'text' OR length(body) <= ${version.textMax}),
  at INTEGER NOT NULL,
  mine INTEGER NOT NULL DEFAULT 0,
  send_state TEXT CHECK (send_state IN (${sqlList(SEND_STATES)})),
  delivered_to INTEGER,
  delivered_of INTEGER,
  extra TEXT NOT NULL DEFAULT '{}',${version.sendProblem ? '\n  send_problem TEXT,' : ''}
  PRIMARY KEY (kind, sender, message_id)
);
CREATE INDEX ${name}_conversation_at ON ${name} (conversation, at);
`;

/** The table as `chatHistory` and `chatShapes` made it: our own 200-character text limit. */
const BEFORE_RECEIVED_LENGTH = { textMax: MAX_TEXT_CHARS, sendProblem: false } as const;

/** The table copied into a new one made as `version`, which then takes its name and index. */
const remadeChatMessages = (version: ChatTableVersion) => `
${chatMessagesTable('chat_messages_next', version)}
INSERT INTO chat_messages_next SELECT * FROM chat_messages;
DROP INDEX chat_messages_conversation_at;
DROP TABLE chat_messages;
ALTER TABLE chat_messages_next RENAME TO chat_messages;
DROP INDEX chat_messages_next_conversation_at;
CREATE INDEX chat_messages_conversation_at ON chat_messages (conversation, at);
`;

/**
 * Chat history (texts and system cards), kept across app restarts. Replaces
 * the unused `messages` table from version 1. Its kinds as they were then: `chatShapes` added
 * shapes.
 */
export const chatHistory = `
DROP INDEX messages_channel_sent_at;
DROP TABLE messages;
${chatMessagesTable('chat_messages', {
  ...BEFORE_RECEIVED_LENGTH,
  kinds: CHAT_ITEM_KINDS.filter((k) => k !== 'shape'),
})}`;

/**
 * Pins, lines and areas shared in direct messages, kept with their conversation on this phone
 * only (never the club's stands, areas or property line): chat history takes the `shape` kind.
 * The table is remade with the new CHECK and its rows copied over.
 */
export const chatShapes = remadeChatMessages({
  ...BEFORE_RECEIVED_LENGTH,
  kinds: CHAT_ITEM_KINDS,
});

/**
 * Why our own text or shape last failed to send (a SendProblem from @huntclub/mesh), so a restart
 * shows the same plain-words reason and Try again. No CHECK: the mesh package may name new
 * problems, and SQLite cannot widen a CHECK in place; the app reads back only names it knows
 * (db/chatHistory.ts). A later remake of `chat_messages` keeps it (`sendProblem`).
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

/**
 * A received text as long as a packet carries (audit: one over 200 characters was silently not
 * saved). Stock Meshtastic clients may send up to a whole packet, MAX_DATA_PAYLOAD_BYTES (a
 * character is at least one byte, so a body that fits a packet fits the CHECK). Our own texts
 * keep the 200-byte cap where they are written (mesh TEXT_MAX_BYTES).
 */
export const chatReceivedTextLength = remadeChatMessages({
  kinds: CHAT_ITEM_KINDS,
  textMax: MAX_DATA_PAYLOAD_BYTES,
  sendProblem: true,
});
