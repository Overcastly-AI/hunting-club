import { useSyncExternalStore } from 'react';

import { appAway, type AwayState } from '../notifications/away';
import { chatStore } from './chatStore';
import type { ChatItem, ChatStore, ConversationKey } from './model';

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
 * Where each conversation's read mark is kept between app runs (SQLite: db/chatReads.ts): the time
 * of the newest message in it when it was last shown (lastReadAt).
 */
export type ChatReads = {
  load(): Promise<ReadonlyMap<ConversationKey, number>>;
  /** Saves a conversation's mark; never moves a saved one back. */
  save(conversation: ConversationKey, lastReadAt: number): Promise<void>;
};

/**
 * Messages from others not yet seen, per conversation, for the Chat tab's badge and for jumping
 * to the first of them. A message counts unless its conversation is on screen with the app in
 * front. It clears when its conversation is shown, which marks the conversation read up to its
 * newest message (lastReadAt). Saved history counts what is newer than its conversation's mark,
 * so unread survives a relaunch; a message heard in this run counts whatever its time (one heard
 * late can be older than the mark). Nothing here leaves the phone.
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
  /** Loads the saved read marks and saves each new one (once, with the app's database). */
  keep: (reads: ChatReads) => () => void;
  subscribe: (listener: () => void) => () => void;
  dispose: () => void;
};

/** Oldest unread first; the same time keeps the order they arrived in. */
const byFirstUnread = (a: UnreadConversation, b: UnreadConversation) => a.firstAt - b.firstAt;

/** Each conversation's unread among `items` (in the store's order), oldest unread first. */
function unreadIn(
  items: readonly ChatItem[],
  isUnread: (item: ChatItem) => boolean,
): UnreadConversation[] {
  const unread = new Map<ConversationKey, UnreadConversation>();
  for (const item of items) {
    if (!isUnread(item)) continue;
    const was = unread.get(item.conversation);
    // A message heard late can be older than the first one counted: it is the first now.
    const first = !was || item.at < was.firstAt ? { firstId: item.id, firstAt: item.at } : was;
    unread.set(item.conversation, {
      conversation: item.conversation,
      count: (was?.count ?? 0) + 1,
      firstId: first.firstId,
      firstAt: first.firstAt,
    });
  }
  return [...unread.values()].sort(byFirstUnread);
}

const sameUnread = (a: readonly UnreadConversation[], b: readonly UnreadConversation[]) =>
  a.length === b.length &&
  a.every((u, i) => {
    const v = b[i]!;
    const same = u.conversation === v.conversation && u.count === v.count;
    return same && u.firstId === v.firstId && u.firstAt === v.firstAt;
  });

/**
 * Each conversation's read mark (the time of its newest message when it was last shown), kept in
 * memory and, once `keep` has a ChatReads, loaded from and saved to the phone. A mark never moves
 * back.
 */
function createReadMarks() {
  const marks = new Map<ConversationKey, number>();
  let reads: ChatReads | null = null;
  let loaded = false;
  const set = (conversation: ConversationKey, at: number) => {
    const was = marks.get(conversation);
    if (was !== undefined && was >= at) return false;
    marks.set(conversation, at);
    return true;
  };
  return {
    /** The saved marks are in: saved history counts by them (before, only this run's messages). */
    isLoaded: () => loaded,
    /** Whether a message at `at` in `conversation` is newer than its mark. */
    isAfter: (conversation: ConversationKey, at: number) =>
      at > (marks.get(conversation) ?? -Infinity),
    /** `conversation` was shown with `items` in it: marked read up to the newest. */
    readUpTo(conversation: ConversationKey, items: readonly ChatItem[]) {
      if (items.length === 0) return;
      const mark = Math.max(...items.map((i) => i.at));
      // A mark not saved only counts that conversation's history again after a relaunch.
      if (set(conversation, mark)) void reads?.save(conversation, mark).catch(() => undefined);
    },
    keep(store: ChatReads, onLoaded: () => void): () => void {
      reads = store;
      let kept = true;
      void store
        .load()
        .then((saved) => {
          if (!kept) return;
          saved.forEach((at, conversation) => set(conversation, at));
          loaded = true;
          onLoaded();
        })
        // Not read: saved history stays uncounted, as it was seen before (this run's still count).
        .catch(() => undefined);
      return () => {
        kept = false;
        if (reads === store) reads = null;
      };
    },
  };
}

/**
 * The unread list as screens read it, counted again from the store's items on each change: the
 * same array (and no listener called) until it changes.
 */
function createUnreadList(items: () => readonly ChatItem[], isUnread: (item: ChatItem) => boolean) {
  const listeners = new Set<() => void>();
  let list: readonly UnreadConversation[] = [];
  let total = 0;
  const recount = () => {
    const next = unreadIn(items(), isUnread);
    if (sameUnread(next, list)) return;
    list = next;
    total = list.reduce((sum, u) => sum + u.count, 0);
    listeners.forEach((l) => l());
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return { list: () => list, total: () => total, recount, subscribe };
}

export function createUnreadStore(
  chat: Pick<ChatStore, 'onChange' | 'getSnapshot' | 'subscribe'>,
  away: AwayState = appAway,
): UnreadStore {
  const marks = createReadMarks();
  /** Messages from others heard in this run while their conversation was not on screen. */
  const heardUnseen = new Set<string>();
  let viewing: ConversationKey | null = null;
  const unread = createUnreadList(
    chat.getSnapshot,
    (item) =>
      item.kind !== 'system' &&
      !item.mine &&
      (heardUnseen.has(item.id) || (marks.isLoaded() && marks.isAfter(item.conversation, item.at))),
  );
  const read = (conversation: ConversationKey | null) => {
    if (!conversation) return;
    const shown = chat.getSnapshot().filter((i) => i.conversation === conversation);
    shown.forEach((i) => heardUnseen.delete(i.id));
    marks.readUpTo(conversation, shown);
    unread.recount();
  };
  const offs = [
    // Every change in the store (history loaded, a party's chat forgotten) counts again.
    chat.subscribe(unread.recount),
    chat.onChange((change) => {
      if (change.type !== 'add') return;
      const { item } = change;
      if (item.kind === 'system' || item.mine) return;
      if (item.conversation === viewing && !away.isAway()) return read(item.conversation);
      heardUnseen.add(item.id);
      unread.recount();
    }),
    // Back in the app on a conversation: it has been read now.
    away.onChange((isAway) => (isAway ? undefined : read(viewing))),
  ];
  return {
    total: unread.total,
    count: (conversation) => unread.list().find((u) => u.conversation === conversation)?.count ?? 0,
    list: unread.list,
    view(conversation) {
      viewing = conversation;
      read(conversation);
    },
    keep: (reads) => marks.keep(reads, unread.recount),
    subscribe: unread.subscribe,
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
