import { SEND_PROBLEMS, type SendProblem, type SharedShapeData } from '@huntclub/mesh';

import type { ChatHistory } from '../chat/history';
import {
  CHAT_HISTORY_LIMIT,
  chatItemId,
  type ChatItem,
  type ChatItemKind,
  type ConversationKey,
  type SendState,
} from '../chat/model';
import type { HunterPlace } from '../map/types';
import type { SqlDatabase } from './types';

type Row = {
  kind: ChatItemKind;
  sender: number;
  message_id: number;
  conversation: ConversationKey;
  body: string;
  at: number;
  mine: number;
  send_state: SendState | null;
  delivered_to: number | null;
  delivered_of: number | null;
  /** Migration 21; unknown names (from a newer mesh package) read back as no reason. */
  send_problem: string | null;
  extra: string;
};

const knownProblem = (name: string | null): SendProblem | undefined =>
  SEND_PROBLEMS.find((problem) => problem === name);

/** Display-only fields kept as JSON (a shape's label is its body). */
type Extra = {
  fromName: string;
  place?: HunterPlace;
  event?: Extract<ChatItem, { kind: 'system' }>['event'];
  /** A system card from a hunter sharing zone only (no pin). */
  zoneOnly?: boolean;
  shape?: Omit<SharedShapeData, 'label'>;
};

function toItem(row: Row): ChatItem {
  const extra = JSON.parse(row.extra) as Extra;
  const identity = {
    id: chatItemId(row.kind, row.sender, row.message_id),
    from: row.sender,
    messageId: row.message_id,
    conversation: row.conversation,
    fromName: extra.fromName,
    at: row.at,
  };
  if (row.kind === 'system') {
    return {
      ...identity,
      kind: 'system',
      event: extra.event!,
      text: row.body,
      ...(extra.zoneOnly ? { zoneOnly: true } : {}),
    };
  }
  const mine = row.mine === 1;
  const problem = knownProblem(row.send_problem);
  const delivery = {
    mine,
    ...(row.send_state ? { sendState: row.send_state } : {}),
    ...(problem ? { problem } : {}),
    ...(row.delivered_to !== null && row.delivered_of !== null
      ? { delivered: { to: row.delivered_to, of: row.delivered_of } }
      : {}),
  };
  if (row.kind === 'shape') {
    const shape = { ...extra.shape!, ...(row.body ? { label: row.body } : {}) };
    return { ...identity, kind: 'shape', shape, ...delivery };
  }
  return {
    ...identity,
    kind: 'text',
    text: row.body,
    ...(extra.place ? { place: extra.place } : {}),
    // Our own texts keep the packet id they were first sent with (their message id).
    ...(mine ? { packetId: row.message_id } : {}),
    ...delivery,
  };
}

/** The row's body: a text's words, a card's line, a shape's label. */
const bodyOf = (item: ChatItem) => (item.kind === 'shape' ? (item.shape.label ?? '') : item.text);

function extraOf(item: ChatItem): Extra {
  return {
    fromName: item.fromName,
    ...(item.kind === 'text' && item.place ? { place: item.place } : {}),
    ...(item.kind === 'system'
      ? { event: item.event, ...(item.zoneOnly ? { zoneOnly: true } : {}) }
      : {}),
    ...(item.kind === 'shape'
      ? { shape: { shape: item.shape.shape, points: item.shape.points } }
      : {}),
  };
}

/** Saves a message, then trims its conversation to the newest CHAT_HISTORY_LIMIT, together. */
async function addItem(db: SqlDatabase, item: ChatItem): Promise<void> {
  const tracked = item.kind === 'system' ? undefined : item;
  await db.withTransactionAsync(async (tx) => {
    await tx.runAsync(
      `INSERT OR IGNORE INTO chat_messages
         (kind, sender, message_id, conversation, body, at, mine, send_state,
          delivered_to, delivered_of, send_problem, extra)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      item.kind,
      item.from,
      item.messageId,
      item.conversation,
      bodyOf(item),
      item.at,
      tracked?.mine ? 1 : 0,
      tracked?.sendState ?? null,
      tracked?.delivered?.to ?? null,
      tracked?.delivered?.of ?? null,
      tracked?.problem ?? null,
      JSON.stringify(extraOf(item)),
    );
    await tx.runAsync(
      `DELETE FROM chat_messages WHERE conversation = ? AND rowid NOT IN (
         SELECT rowid FROM chat_messages WHERE conversation = ?
         ORDER BY at DESC, rowid DESC LIMIT ?)`,
      item.conversation,
      item.conversation,
      CHAT_HISTORY_LIMIT,
    );
  });
}

/** Chat history in the phone's SQLite database (newest CHAT_HISTORY_LIMIT per conversation). */
export function sqliteChatHistory(db: SqlDatabase): ChatHistory {
  return {
    async load() {
      const rows = await db.getAllAsync<Row>('SELECT * FROM chat_messages ORDER BY at, rowid');
      return rows.map(toItem);
    },
    add: (item) => addItem(db, item),
    async update(item) {
      await db.runAsync(
        `UPDATE chat_messages SET send_state = ?, delivered_to = ?, delivered_of = ?,
           send_problem = ?
         WHERE kind = ? AND sender = ? AND message_id = ?`,
        item.sendState ?? null,
        item.delivered?.to ?? null,
        item.delivered?.of ?? null,
        item.problem ?? null,
        item.kind,
        item.from,
        item.messageId,
      );
    },
    async forget(conversation, before) {
      if (before === undefined) {
        await db.runAsync('DELETE FROM chat_messages WHERE conversation = ?', conversation);
      } else {
        await db.runAsync(
          'DELETE FROM chat_messages WHERE conversation = ? AND at < ?',
          conversation,
          before,
        );
      }
    },
  };
}
