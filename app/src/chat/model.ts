import type { SendProblem, SharedShapeData } from '@huntclub/mesh';

import type { HunterPlace } from '../map/types';

/** Chat segments (docs/SPEC.md "Chat"): Party and Direct free; Whole Club, Hunting Party and Direct for clubs. */
export type ChatSegment = 'club' | 'party' | 'direct';

export const SEGMENT_LABELS: Record<ChatSegment, string> = {
  club: 'Whole club',
  party: 'Party',
  direct: 'Direct',
};

/**
 * The segments Chat shows. A club shows Party only while a party exists inside it (a club with no
 * party has no party channel on the radio, so a Party message would go nowhere). A free hunter
 * always has Party: the radio's own channel is the party's.
 */
export function chatSegments(club: boolean, clubParty = false): readonly ChatSegment[] {
  if (!club) return ['party', 'direct'];
  return clubParty ? ['club', 'party', 'direct'] : ['club', 'direct'];
}

/** A conversation: a group segment, or a direct thread with one node. */
export type ConversationKey = `group:${'club' | 'party'}` | `direct:${number}`;

export const groupConversation = (segment: 'club' | 'party'): ConversationKey => `group:${segment}`;
export const directConversation = (node: number): ConversationKey => `direct:${node}`;
/** The other hunter's node in a direct conversation; undefined for a group. */
export const directPeer = (key: ConversationKey): number | undefined =>
  key.startsWith('direct:') ? Number(key.slice('direct:'.length)) : undefined;
/** The Chat segment a conversation sits in. */
export const conversationSegment = (key: ConversationKey): ChatSegment =>
  key === 'group:club' ? 'club' : key === 'group:party' ? 'party' : 'direct';

export const SEND_STATES = ['sending', 'sent', 'failed'] as const;
export type SendState = (typeof SEND_STATES)[number];

/**
 * Our own message's progress: the radio's send state, who has it (app-level receipts; for a
 * direct message, also the other radio's own ack), and why it failed.
 */
type Delivery = {
  sendState?: SendState;
  /**
   * The Meshtastic packet id it went out under (the radio's ack refers to it). A text keeps its
   * first packet id on every resend (it is the text's message id); a shape's packet id is
   * separate from its app message id.
   */
  packetId?: number;
  delivered?: { to: number; of: number };
  /** Why the last try failed, as the radio told us (saved with the message). */
  problem?: SendProblem;
};

/**
 * A message's identity on the mesh: who sent it and their id for it (the
 * Meshtastic packet id for texts, the app message id for system cards).
 * The spec de-duplicates on (sender, message id); `id` is built from them.
 */
type MeshIdentity = { id: string; from: number; messageId: number };

export const CHAT_ITEM_KINDS = ['text', 'system', 'shape'] as const;
export type ChatItemKind = (typeof CHAT_ITEM_KINDS)[number];

export const chatItemId = (kind: ChatItemKind, from: number, messageId: number): string =>
  `${kind === 'text' ? 'text' : 'app'}:${from}:${messageId}`;

export type ChatItem =
  | (MeshIdentity & {
      kind: 'text';
      conversation: ConversationKey;
      fromName: string;
      mine: boolean;
      text: string;
      at: number;
      /** Where the sender was hunting when they sent it. */
      place?: HunterPlace;
    } & Delivery)
  | (MeshIdentity & {
      kind: 'system';
      conversation: ConversationKey;
      event: 'checkIn' | 'checkOut' | 'help' | 'harvest';
      fromName: string;
      at: number;
      text: string;
      /**
       * The hunter shared zone only (Location privacy): the card names their zone, never a spot,
       * and shows no pin.
       */
      zoneOnly?: boolean;
    })
  /**
   * A pin, line or area shared in a direct message (a SharedShape app message). It belongs to
   * this conversation on this phone only: never a club stand, area or property line.
   */
  | (MeshIdentity & {
      kind: 'shape';
      conversation: ConversationKey;
      fromName: string;
      mine: boolean;
      at: number;
      shape: SharedShapeData;
    } & Delivery);

export type TextItem = Extract<ChatItem, { kind: 'text' }>;
export type ShapeItem = Extract<ChatItem, { kind: 'shape' }>;
/** A message of ours whose delivery is tracked: a text or a shared shape. */
export type TrackedItem = TextItem | ShapeItem;
/** What changes on our own message as it goes out (an undefined field is removed). */
export type TrackedPatch = Pick<TrackedItem, 'sendState' | 'delivered' | 'problem' | 'packetId'>;

const isTracked = (item: ChatItem): item is TrackedItem => item.kind !== 'system' && item.mine;

/** Messages kept per conversation, in memory and on the phone (the newest). */
export const CHAT_HISTORY_LIMIT = 200;

/**
 * A conversation forgotten: all of it, or (`before`, ms) what is older than that. Saved history
 * and the phone's notices may hold more of it than the store does.
 */
export type ChatForget = { type: 'forget'; conversation: ConversationKey; before?: number };

/** What changed in the store (for saving history). */
export type ChatChange =
  { type: 'add'; item: ChatItem } | { type: 'update'; item: TrackedItem } | ChatForget;

/** Whether forgetting `before` (ms; undefined: the whole conversation) takes something at `at`. */
export const forgetsAt = (before: number | undefined, at: number): boolean =>
  before === undefined || at < before;

export type ChatStore = {
  getSnapshot: () => readonly ChatItem[];
  subscribe: (listener: () => void) => () => void;
  /** Each new or changed item; not called for `hydrate`. */
  onChange: (listener: (change: ChatChange) => void) => () => void;
  /** Adds a message unless one with the same (sender, message id) is already here. */
  add: (item: ChatItem) => void;
  /**
   * Updates our own text or shape: by the Meshtastic packet id it went out under (the radio's
   * send state), or by its message id (a retry, or the id a Receipt names: a text's packet id,
   * kept on resend, or a shape's app message id).
   */
  updateMine: (by: 'packetId' | 'messageId', id: number, patch: TrackedPatch) => void;
  /** Merges saved history in (by time), skipping what arrived again since start. */
  hydrate: (saved: readonly ChatItem[]) => void;
  /**
   * Drops a whole conversation (a party left: its chat goes with it), or only what is older than
   * `before` (ms: what was said before the party now joined).
   */
  forget: (conversation: ConversationKey, before?: number) => void;
};

/** Keeps the newest CHAT_HISTORY_LIMIT items of each conversation (by time). */
export function trimHistory(items: readonly ChatItem[]): ChatItem[] {
  const kept = new Set<ChatItem>();
  const byConversation = new Map<ConversationKey, ChatItem[]>();
  for (const item of items) {
    byConversation.set(item.conversation, [...(byConversation.get(item.conversation) ?? []), item]);
  }
  for (const list of byConversation.values()) {
    list
      .slice()
      .sort((a, b) => b.at - a.at)
      .slice(0, CHAT_HISTORY_LIMIT)
      .forEach((item) => kept.add(item));
  }
  return items.filter((item) => kept.has(item));
}

/** Our message with `patch` applied: a key patched to undefined is dropped. */
function patched(item: TrackedItem, patch: TrackedPatch): TrackedItem {
  const next: TrackedItem = { ...item, ...patch };
  for (const key of Object.keys(patch) as (keyof TrackedPatch)[]) {
    if (patch[key] === undefined) delete next[key];
  }
  return next;
}

export function createChatStore(): ChatStore {
  let items: readonly ChatItem[] = [];
  const listeners = new Set<() => void>();
  const changeListeners = new Set<(change: ChatChange) => void>();
  const set = (next: readonly ChatItem[]) => {
    items = next;
    listeners.forEach((l) => l());
  };
  const changed = (change: ChatChange) => changeListeners.forEach((l) => l(change));
  return {
    getSnapshot: () => items,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    onChange(listener) {
      changeListeners.add(listener);
      return () => changeListeners.delete(listener);
    },
    add(item) {
      if (items.some((i) => i.id === item.id)) return;
      set(trimHistory([...items, item]));
      changed({ type: 'add', item });
    },
    updateMine(by, id, patch) {
      const updated: TrackedItem[] = [];
      set(
        items.map((i) => {
          if (!isTracked(i) || i[by] !== id) return i;
          const next = patched(i, patch);
          updated.push(next);
          return next;
        }),
      );
      updated.forEach((item) => changed({ type: 'update', item }));
    },
    hydrate(saved) {
      const here = new Set(items.map((i) => i.id));
      const merged = [...saved.filter((i) => !here.has(i.id)), ...items];
      set(trimHistory(merged.sort((a, b) => a.at - b.at)));
    },
    forget(conversation, before) {
      const goes = (i: ChatItem) => i.conversation === conversation && forgetsAt(before, i.at);
      if (items.some(goes)) set(items.filter((i) => !goes(i)));
      // Said even when none is here now: saved history and notices may still hold it.
      changed({ type: 'forget', conversation, ...(before !== undefined ? { before } : {}) });
    },
  };
}

/** One conversation, oldest first. */
export function conversationItems(items: readonly ChatItem[], key: ConversationKey): ChatItem[] {
  return items.filter((i) => i.conversation === key).sort((a, b) => a.at - b.at);
}

/** Direct threads, most recent first. */
export function directPeers(items: readonly ChatItem[]): { node: number; lastAt: number }[] {
  const lastAt = new Map<number, number>();
  for (const item of items) {
    const node = directPeer(item.conversation);
    if (node === undefined) continue;
    lastAt.set(node, Math.max(lastAt.get(node) ?? 0, item.at));
  }
  return [...lastAt]
    .map(([node, at]) => ({ node, lastAt: at }))
    .sort((a, b) => b.lastAt - a.lastAt);
}
