/** Where the Chat tab opens (ChatOpening), and what an opening says about the tab's state. */
import { conversationSegment, directPeer, type ChatSegment, type ConversationKey } from './model';

/**
 * Where the Chat tab opens: a direct thread, and whether its Share on map menu is open (the
 * dev-only screenshot mode), or a group conversation (a tapped notification, the first unread),
 * either one scrolled to the message `focus` and marked; or the pick between conversations with
 * unread.
 */
export type ChatOpening =
  | { peer: number; attaching: boolean; focus?: string }
  | { group: 'club' | 'party'; focus?: string }
  | { pick: true };

/** The opening for a conversation, at one message (a tapped notification, the first unread). */
export function openingFor(conversation: ConversationKey, focus?: string): ChatOpening {
  const peer = directPeer(conversation);
  const at = focus === undefined ? {} : { focus };
  return peer === undefined
    ? { group: conversationSegment(conversation) === 'club' ? 'club' : 'party', ...at }
    : { peer, attaching: false, ...at };
}

export const openingPeer = (opening: ChatOpening) => ('peer' in opening ? opening.peer : null);
export const openingAttaching = (opening: ChatOpening) =>
  'attaching' in opening && opening.attaching;
export const openingFocus = (opening: ChatOpening) =>
  'focus' in opening ? opening.focus : undefined;
export const openingPick = (opening: ChatOpening) => 'pick' in opening;

/** The segment an opening shows: a group this phone has, Direct, or (a pick) the first. */
export const openingSegment = (o: ChatOpening, segments: readonly ChatSegment[]): ChatSegment =>
  'group' in o
    ? segments.includes(o.group)
      ? o.group
      : segments[0]!
    : 'peer' in o
      ? 'direct'
      : segments[0]!;
