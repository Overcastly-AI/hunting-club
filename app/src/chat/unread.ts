import { useSyncExternalStore } from 'react';

import { appAway, type AwayState } from '../notifications/away';
import { chatStore } from './chatStore';
import type { ChatStore, ConversationKey } from './model';

/**
 * Messages from others not yet seen, per conversation, for the Chat tab's badge. A message counts
 * unless its conversation is on screen with the app in front. It clears when its conversation is
 * shown. Counted from this app run's new messages (history loaded from the phone was seen before).
 */
export type UnreadStore = {
  /** Unread messages in every conversation. */
  total(): number;
  /** Unread messages in one conversation. */
  count(conversation: ConversationKey): number;
  /** The conversation now on screen (null: none); showing one reads it. */
  view(conversation: ConversationKey | null): void;
  subscribe(listener: () => void): () => void;
  dispose(): void;
};

export function createUnreadStore(
  chat: Pick<ChatStore, 'onChange'>,
  away: AwayState = appAway,
): UnreadStore {
  const counts = new Map<ConversationKey, number>();
  const listeners = new Set<() => void>();
  let viewing: ConversationKey | null = null;
  let total = 0;
  const changed = () => {
    total = [...counts.values()].reduce((sum, n) => sum + n, 0);
    listeners.forEach((l) => l());
  };
  const read = (conversation: ConversationKey | null) => {
    if (conversation && counts.delete(conversation)) changed();
  };
  const offs = [
    chat.onChange((change) => {
      const { item } = change;
      if (change.type !== 'add' || item.kind === 'system' || item.mine) return;
      if (item.conversation === viewing && !away.isAway()) return;
      counts.set(item.conversation, (counts.get(item.conversation) ?? 0) + 1);
      changed();
    }),
    // Back in the app on a conversation: it has been read now.
    away.onChange((isAway) => (isAway ? undefined : read(viewing))),
  ];
  return {
    total: () => total,
    count: (conversation) => counts.get(conversation) ?? 0,
    view(conversation) {
      viewing = conversation;
      read(conversation);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose: () => offs.forEach((off) => off()),
  };
}

/** The app's unread counts, fed by the app's chat store. */
export const unreadStore = createUnreadStore(chatStore);

/** Unread messages in every conversation (the Chat tab's badge). */
export function useUnreadTotal(): number {
  return useSyncExternalStore(unreadStore.subscribe, unreadStore.total);
}
