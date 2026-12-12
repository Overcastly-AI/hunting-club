/**
 * Which conversation the Chat tab shows: the segment, the person (Direct), the Share on map menu,
 * the message to scroll to, and the unread pick; and how a new opening or a tapped segment moves
 * them.
 */
import { useState } from 'react';

import {
  conversationSegment,
  directConversation,
  directPeer,
  groupConversation,
  type ChatSegment,
  type ConversationKey,
} from './model';
import {
  openingAttaching,
  openingFocus,
  openingPeer,
  openingPick,
  openingSegment,
  type ChatOpening,
} from './opening';
import { unreadTarget, type UnreadConversation } from './unread';

/** The tab's state as an opening sets it; a new opening applies during render. */
function useOpeningState(opening: ChatOpening | undefined, segments: readonly ChatSegment[]) {
  const [chosen, setSegment] = useState<ChatSegment>(
    opening ? openingSegment(opening, segments) : segments[0]!,
  );
  const [peer, setPeer] = useState<number | null>(opening ? openingPeer(opening) : null);
  const [attaching, setAttaching] = useState(opening ? openingAttaching(opening) : false);
  // The message to scroll to and mark (once), and whether the unread pick is up.
  const [focus, setFocus] = useState(opening ? openingFocus(opening) : undefined);
  const [picking, setPicking] = useState(opening ? openingPick(opening) : false);
  // A new opening applies, during render (no effect round trip): the tab stays mounted.
  const [lastOpening, setLastOpening] = useState(opening);
  if (opening !== lastOpening) {
    setLastOpening(opening);
    if (opening) {
      setSegment(openingSegment(opening, segments));
      setPeer(openingPeer(opening));
      setAttaching(openingAttaching(opening));
      setFocus(openingFocus(opening));
      setPicking(openingPick(opening));
    }
  }
  const state = { chosen, peer, attaching, focus, picking };
  return { ...state, setSegment, setPeer, setAttaching, setFocus, setPicking };
}

/** The conversation on screen: none under the pick or the Direct list. */
function conversationOf(
  pick: unknown,
  segment: ChatSegment,
  peer: number | null,
): ConversationKey | null {
  if (pick !== null) return null;
  if (segment !== 'direct') return groupConversation(segment);
  return peer === null ? null : directConversation(peer);
}

export function useChatNavigation(
  opening: ChatOpening | undefined,
  segments: readonly ChatSegment[],
  unread: readonly UnreadConversation[],
) {
  const state = useOpeningState(opening, segments);
  const { setSegment, setPeer, setAttaching, setFocus, setPicking } = state;
  // A segment that went away (the club's party ended) falls back to the first one.
  const segment = segments.includes(state.chosen) ? state.chosen : segments[0]!;
  // The pick (oldest unread first) shows while some conversation still has unread; else Chat.
  const pick = state.picking && unread.length > 0 ? unread : null;
  /** Opens a conversation at a message (a pick, or a segment's first unread). */
  const openAt = (key: ConversationKey, message: string) => {
    setPicking(false);
    setSegment(conversationSegment(key));
    setPeer(directPeer(key) ?? null);
    setAttaching(false);
    setFocus(message);
  };
  /**
   * A segment tapped: its first unread message when one conversation in it has unread; the
   * Direct list (unread first, with counts) when several people do; else as it was left.
   */
  const chooseSegment = (s: ChatSegment) => {
    const target = unreadTarget(unread, (c) => conversationSegment(c) === s);
    if (target.kind === 'open') return openAt(target.conversation, target.message);
    setPicking(false);
    setSegment(s);
    setPeer(null);
    setFocus(undefined);
  };
  const conversation = conversationOf(pick, segment, state.peer);
  return { ...state, segment, pick, conversation, openAt, chooseSegment };
}
