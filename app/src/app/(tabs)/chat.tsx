import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { ChatScreen, openingFor, type ChatOpening } from '../../chat/ChatScreen';
import type { ConversationKey } from '../../chat/model';
import { conversationParam, type ChatRouteParams } from '../../chat/routes';
import { firstUnreadIn, unreadStore } from '../../chat/unread';
import { screenshotMode } from '../../screenshot';
import { SHOT_PARAM } from '../../screenshot/shotParam';

export default function ChatTab() {
  // The shot param is read only by the dev-only screenshot mode (null in every other build).
  const params = useLocalSearchParams<ChatRouteParams & { [SHOT_PARAM]?: string }>();
  // A tapped notification's conversation, or the first unread's; each tap (its message) opens
  // it again, at its oldest unread message (else the notice's own). Or the pick of conversations
  // with unread (the Chat tab tapped with unread in several).
  const conversation = conversationParam(params.conversation);
  const opening = useMemo(
    (): ChatOpening | undefined =>
      params.pick
        ? { pick: true }
        : conversation
          ? openingFor(
              conversation,
              firstUnreadIn(unreadStore.list(), conversation, params.message),
            )
          : undefined,
    [conversation, params.message, params.pick],
  );
  // The conversation on screen is read while this tab is in front.
  const focused = useIsFocused();
  const [shown, setShown] = useState<ConversationKey | null>(null);
  useEffect(() => {
    unreadStore.view(focused ? shown : null);
  }, [focused, shown]);
  useEffect(() => () => unreadStore.view(null), []);
  return (
    <ChatScreen
      {...(opening ? { opening } : {})}
      {...screenshotMode?.chatProps(params[SHOT_PARAM])}
      onShow={setShown}
    />
  );
}
