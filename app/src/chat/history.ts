import type { Unsubscribe } from '@huntclub/mesh';

import {
  forgetsAt,
  type ChatChange,
  type ChatItem,
  type ChatStore,
  type ConversationKey,
  type TrackedItem,
} from './model';

/** Where chat history is kept between app runs (SQLite in the app). */
export type ChatHistory = {
  /** Saved items, oldest first. */
  load(): Promise<ChatItem[]>;
  /** Saves a new item; ignores one already saved with the same (sender, message id). */
  add(item: ChatItem): Promise<void>;
  /** Saves our own text's or shape's new send state, delivery counts and failure reason. */
  update(item: TrackedItem): Promise<void>;
  /** Deletes a whole conversation, or what of it is older than `before` (ChatStore.forget). */
  forget(conversation: ConversationKey, before?: number): Promise<void>;
};

/**
 * A text or shape still "sending" when the app closed never got its result (the
 * radio link and its tracker went with the app): show it as not sent.
 */
export function restored(item: ChatItem): ChatItem {
  return item.kind !== 'system' && item.sendState === 'sending'
    ? { ...item, sendState: 'failed' }
    : item;
}

/** The history write for one change in the store. */
function saveChange(history: ChatHistory, change: ChatChange): Promise<void> {
  switch (change.type) {
    case 'add':
      return history.add(change.item);
    case 'update':
      return history.update(change.item);
    case 'forget':
      return history.forget(change.conversation, change.before);
  }
}

/**
 * Loads saved history into the store, then saves every item already there
 * and every new, changed or forgotten one, in order. Saving never blocks chat; a failed write is
 * dropped (and never logged: it holds a message body). What of a conversation was forgotten
 * before the saved history arrives does not come back with it.
 */
export function persistChat(store: ChatStore, history: ChatHistory): Unsubscribe {
  let stopped = false;
  let writes = Promise.resolve();
  /** What was forgotten of each conversation (ChatStore.forget's `before`; Infinity: all of it). */
  const forgotten = new Map<ConversationKey, number>();
  const write = (task: () => Promise<void>) => {
    writes = writes.then(task).catch(() => undefined);
  };
  // Anything that arrived before this started (saving ignores what is already saved).
  for (const item of store.getSnapshot()) write(() => history.add(item));
  const off = store.onChange((change) => {
    if (change.type === 'forget') {
      const before = change.before ?? Infinity;
      forgotten.set(change.conversation, Math.max(before, forgotten.get(change.conversation) ?? 0));
    }
    write(() => saveChange(history, change));
  });
  void history
    .load()
    .then((saved) => {
      if (stopped) return;
      const kept = (i: ChatItem) => {
        const before = forgotten.get(i.conversation);
        return before === undefined || !forgetsAt(before, i.at);
      };
      store.hydrate(saved.filter(kept).map(restored));
    })
    .catch(() => undefined);
  return () => {
    stopped = true;
    off();
  };
}
