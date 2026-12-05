import { directPeer, type ConversationKey } from './model';

/** Expo Router path of the Chat tab (src/app/(tabs)/chat.tsx). */
export const CHAT_ROUTE = '/chat';

/** The Chat tab's search params: which conversation to open, and the message that asked for it. */
export type ChatRouteParams = { conversation?: string; message?: string };

/**
 * The Chat tab opened on one conversation (a notification's tap). `message` makes each link new,
 * so a second tap for the same conversation opens it again.
 */
export function chatHref(conversation: ConversationKey, message: string): string {
  const query = `conversation=${encodeURIComponent(conversation)}&message=${encodeURIComponent(message)}`;
  return `${CHAT_ROUTE}?${query}`;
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
