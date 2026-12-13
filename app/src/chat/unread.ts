import { useSyncExternalStore } from 'react';

import { appAway, type AwayState } from '../notifications/away';
import { chatStore } from './chatStore';
import { forgetsAt, type ChatStore, type ConversationKey } from './model';

/** One conversation with messages not yet seen, and where they start. */
export type UnreadConversation = {
  conversation: ConversationKey;
  /** Unread messages in it. */
  count: number;
  /** Its oldest unread message (chat item id) and that message's time. */
  firstId: string;
  firstAt: number;
};

/**
 * Messages from others not yet seen, per conversation, for the Chat tab's badge and for jumping
 * to the first of them. A message counts unless its conversation is on screen with the app in
 * front. It clears when its conversation is shown. Counted from this app run's new messages
 * (history loaded from the phone was seen before). Nothing here leaves the phone.
 */
export type UnreadStore = {
  /** Unread messages in every conversation. */
  total: () => number;
  /** Unread messages in one conversation. */
  count: (conversation: ConversationKey) => number;
  /** Every conversation with unread, oldest unread first (the same array until it changes). */
  list: () => readonly UnreadConversation[];
  /** The conversation now on screen (null: none); showing one reads it. */
  view: (conversation: ConversationKey | null) => void;
  subscribe: (listener: () => void) => () => void;
  dispose: () => void;
};

/** Oldest unread first; the same time keeps the order they arrived in. */
const byFirstUnread = (a: UnreadConversation, b: UnreadConversation) => a.firstAt - b.firstAt;

/** A conversation's unread (`was`, none yet) with one more message, `item`. */
function withUnread(
  was: UnreadConversation | undefined,
  item: { id: string; at: number; conversation: ConversationKey },
): UnreadConversation {
  // A message heard late can be older than the first one counted: it is the first now.
  const first = !was || item.at < was.firstAt ? { firstId: item.id, firstAt: item.at } : was;
  return {
    conversation: item.conversation,
    count: (was?.count ?? 0) + 1,
    firstId: first.firstId,
    firstAt: first.firstAt,
  };
}

export function createUnreadStore(
  chat: Pick<ChatStore, 'onChange'>,
  away: AwayState = appAway,
): UnreadStore {
  const unread = new Map<ConversationKey, UnreadConversation>();
  const listeners = new Set<() => void>();
  let viewing: ConversationKey | null = null;
  let list: readonly UnreadConversation[] = [];
  let total = 0;
  const changed = () => {
    list = [...unread.values()].sort(byFirstUnread);
    total = list.reduce((sum, u) => sum + u.count, 0);
    listeners.forEach((l) => l());
  };
  const read = (conversation: ConversationKey | null) => {
    if (conversation && unread.delete(conversation)) changed();
  };
  const offs = [
    chat.onChange((change) => {
      // A forgotten conversation (a party left) has nothing left to read; one whose first unread
      // was forgotten (an old party's) starts again.
      if (change.type === 'forget') {
        const was = unread.get(change.conversation);
        return was && forgetsAt(change.before, was.firstAt) ? read(change.conversation) : undefined;
      }
      if (change.type !== 'add') return;
      const { item } = change;
      if (item.kind === 'system' || item.mine) return;
      if (item.conversation === viewing && !away.isAway()) return;
      unread.set(item.conversation, withUnread(unread.get(item.conversation), item));
      changed();
    }),
    // Back in the app on a conversation: it has been read now.
    away.onChange((isAway) => (isAway ? undefined : read(viewing))),
  ];
  return {
    total: () => total,
    count: (conversation) => unread.get(conversation)?.count ?? 0,
    list: () => list,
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

/**
 * Where tapping something unread goes: nowhere new (nothing unread), straight to the one
 * conversation's oldest unread message, or a pick between the conversations (oldest unread
 * first). `within` narrows it to some conversations (a Chat segment). The one source of "where
 * is the first unread" for the tab, the segments and a tapped notice.
 */
export type UnreadTarget =
  | { kind: 'none' }
  | { kind: 'open'; conversation: ConversationKey; message: string }
  | { kind: 'pick'; choices: readonly UnreadConversation[] };

export function unreadTarget(
  unread: readonly UnreadConversation[],
  within: (conversation: ConversationKey) => boolean = () => true,
): UnreadTarget {
  const choices = unread.filter((u) => u.count > 0 && within(u.conversation)).sort(byFirstUnread);
  const [only] = choices;
  if (!only) return { kind: 'none' };
  if (choices.length > 1) return { kind: 'pick', choices };
  return { kind: 'open', conversation: only.conversation, message: only.firstId };
}

/** The message a conversation opens at: its oldest unread, else the one asked for (a notice's). */
export function firstUnreadIn(
  unread: readonly UnreadConversation[],
  conversation: ConversationKey,
  fallback?: string,
): string | undefined {
  const target = unreadTarget(unread, (c) => c === conversation);
  return target.kind === 'open' ? target.message : fallback;
}

/** The app's unread counts, fed by the app's chat store. */
export const unreadStore = createUnreadStore(chatStore);

/** Unread messages in every conversation (the Chat tab's badge). */
export function useUnreadTotal(): number {
  return useSyncExternalStore(unreadStore.subscribe, unreadStore.total);
}

/** Every conversation with unread, oldest unread first. */
export function useUnreadList(): readonly UnreadConversation[] {
  return useSyncExternalStore(unreadStore.subscribe, unreadStore.list);
}
