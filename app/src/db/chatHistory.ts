import type { SharedShapeData } from '@huntclub/mesh';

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
  extra: string;
};

/** Display-only fields kept as JSON (a shape's label is its body). */
type Extra = {
  fromName: string;
  place?: HunterPlace;
  event?: Extract<ChatItem, { kind: 'system' }>['event'];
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
    return { ...identity, kind: 'system', event: extra.event!, text: row.body };
  }
  const mine = row.mine === 1;
  const delivery = {
    mine,
    ...(row.send_state ? { sendState: row.send_state } : {}),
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
    // Our own texts are tracked by the packet id they were sent with.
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
    ...(item.kind === 'system' ? { event: item.event } : {}),
    ...(item.kind === 'shape'
      ? { shape: { shape: item.shape.shape, points: item.shape.points } }
      : {}),
  };
}

/** Chat history in the phone's SQLite database (newest CHAT_HISTORY_LIMIT per conversation). */
export function sqliteChatHistory(db: SqlDatabase): ChatHistory {
  return {
    async load() {
      const rows = await db.getAllAsync<Row>('SELECT * FROM chat_messages ORDER BY at, rowid');
      return rows.map(toItem);
    },
    async add(item) {
      const tracked = item.kind === 'system' ? undefined : item;
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `INSERT OR IGNORE INTO chat_messages
             (kind, sender, message_id, conversation, body, at, mine, send_state,
              delivered_to, delivered_of, extra)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
          JSON.stringify(extraOf(item)),
        );
        await db.runAsync(
          `DELETE FROM chat_messages WHERE conversation = ? AND rowid NOT IN (
             SELECT rowid FROM chat_messages WHERE conversation = ?
             ORDER BY at DESC, rowid DESC LIMIT ?)`,
          item.conversation,
          item.conversation,
          CHAT_HISTORY_LIMIT,
        );
      });
    },
    async update(item) {
      await db.runAsync(
        `UPDATE chat_messages SET send_state = ?, delivered_to = ?, delivered_of = ?
         WHERE kind = ? AND sender = ? AND message_id = ?`,
        item.sendState ?? null,
        item.delivered?.to ?? null,
        item.delivered?.of ?? null,
        item.kind,
        item.from,
        item.messageId,
      );
    },
  };
}
