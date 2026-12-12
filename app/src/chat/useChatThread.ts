/** The thread's message opened at (scrolled to and marked), and sending from its composer. */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FlatList } from 'react-native';

import { ChatSendError, retryChat, sendChat, type ChatRadio } from './ChatRadio';
import { chatStore } from './chatStore';
import { conversationItems, type ChatItem, type ConversationKey, type TrackedItem } from './model';
import { RADIO_DID_NOT_TAKE } from './wording';

/** How long a message opened at (the first unread, a notice's) stays marked. */
export const MARK_MS = 3000;

/** Scrolls the inverted thread so message `index` (0 = newest) sits mid-screen. */
export const scrollToMessage = (list: FlatList<ChatItem> | null, index: number) =>
  list?.scrollToIndex({ index, viewPosition: 0.5, animated: true });

/**
 * Scrolls to the message opened at and marks it for a moment. The thread is inverted (newest
 * at index 0); it may not be laid out yet, so a failed scroll goes near it and tries again.
 */
function useMarkedMessage(
  shown: readonly ChatItem[],
  focus: string | undefined,
  setFocus: (focus: string | undefined) => void,
) {
  const thread = useRef<FlatList<ChatItem>>(null);
  const [marked, setMarked] = useState<{ id: string; index: number } | undefined>(undefined);
  // Once the message is here (history can load after the opening), during render as above.
  const focusIndex = focus === undefined ? -1 : shown.findIndex((i) => i.id === focus);
  if (focus !== undefined && focusIndex >= 0) {
    setFocus(undefined);
    setMarked({ id: focus, index: focusIndex });
  }
  useEffect(() => {
    if (marked === undefined) return;
    // After this render's layout.
    const scroll = setTimeout(() => scrollToMessage(thread.current, marked.index));
    const unmark = setTimeout(() => setMarked(undefined), MARK_MS);
    return () => {
      clearTimeout(scroll);
      clearTimeout(unmark);
    };
  }, [marked]);
  return { thread, markedId: marked?.id };
}

/** The composer's draft, sending it (or a quick reply) and retrying, and what went wrong. */
export function useChatSend(radio: ChatRadio | null, conversation: ConversationKey | null) {
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const send = (text: string) => {
    if (!radio || !conversation) return;
    try {
      sendChat(radio, chatStore, conversation, text);
      setProblem(null);
      if (text === draft) setDraft('');
    } catch (error) {
      setProblem(error instanceof ChatSendError ? error.message : RADIO_DID_NOT_TAKE);
    }
  };
  const retry = (item: TrackedItem) => {
    if (!radio) return;
    try {
      retryChat(radio, chatStore, item);
      setProblem(null);
    } catch {
      setProblem(RADIO_DID_NOT_TAKE);
    }
  };
  return { draft, setDraft, problem, send, retry };
}

/**
 * The conversation on screen: its messages (newest first, for the inverted thread), the one
 * opened at, and sending. Kept while the tab shows the people list or the pick, so a draft stays.
 */
export function useChatConversation(
  radio: ChatRadio | null,
  items: readonly ChatItem[],
  {
    conversation,
    focus,
    setFocus,
  }: {
    conversation: ConversationKey | null;
    focus: string | undefined;
    setFocus: (focus: string | undefined) => void;
  },
) {
  const shown = useMemo(
    () => (conversation ? conversationItems(items, conversation).reverse() : []),
    [items, conversation],
  );
  const { thread, markedId } = useMarkedMessage(shown, focus, setFocus);
  const sending = useChatSend(radio, conversation);
  return { shown, thread, markedId, sending };
}
