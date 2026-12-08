import { directConversation, directPeer, type ConversationKey } from './model';
import type { UnreadTarget } from './unread';

/** Expo Router path of the Chat tab (src/app/(tabs)/chat.tsx). */
export const CHAT_ROUTE = '/chat';

/**
 * The Chat tab's search params: which conversation to open and the message to show in it (a
 * notice's message, or the first unread), or `pick` to choose between conversations with unread.
 */
export type ChatRouteParams = { conversation?: string; message?: string; pick?: string };

/**
 * The Chat tab opened on one conversation at one message (a notification's tap, or the first
 * unread). `message` makes each link new, so a second tap for the same conversation opens it again.
 */
export function chatHref(conversation: ConversationKey, message: string): string {
  const query = `conversation=${encodeURIComponent(conversation)}&message=${encodeURIComponent(message)}`;
  return `${CHAT_ROUTE}?${query}`;
}

/**
 * The Chat tab opened on a direct thread with `node` (Message Dale B., from Check In). `tap` (each
 * tap's own value, a time) makes each link new, as `message` does; it names no message, so the
 * thread opens at its newest.
 */
export const directChatHref = (node: number, tap: number): string =>
  chatHref(directConversation(node), String(tap));

/**
 * Where tapping unread goes (the Chat tab with its badge): the first unread message, or the
 * Chat tab's pick of conversations with unread. `tap` (each tap's own value, a time) makes a
 * second pick open again. Undefined: nothing unread, the tab opens as it always does.
 */
export function unreadHref(target: UnreadTarget, tap: number): string | undefined {
  if (target.kind === 'open') return chatHref(target.conversation, target.message);
  if (target.kind === 'pick') return `${CHAT_ROUTE}?pick=${tap}`;
  return undefined;
}

/** The conversation a Chat tab link asks for, if it names a real one. */
export function conversationParam(value: string | undefined): ConversationKey | undefined {
  if (value === 'group:party' || value === 'group:club') return value;
  if (value?.startsWith('direct:')) {
    const node = directPeer(value as ConversationKey);
    if (node !== undefined && Number.isInteger(node) && node > 0) return value as ConversationKey;
  }
  return undefined;
}
