import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';

import { ChatScreen, openingFor } from '../../chat/ChatScreen';
import type { ConversationKey } from '../../chat/model';
import { conversationParam, type ChatRouteParams } from '../../chat/routes';
import { unreadStore } from '../../chat/unread';
import { screenshotMode } from '../../screenshot';
import { SHOT_PARAM } from '../../screenshot/shotParam';

export default function ChatTab() {
  // The shot param is read only by the dev-only screenshot mode (null in every other build).
  const params = useLocalSearchParams<ChatRouteParams & { [SHOT_PARAM]?: string }>();
  // A tapped notification's conversation; each tap (its message) opens it again.
  const conversation = conversationParam(params.conversation);
  const opening = useMemo(
    () => (conversation ? openingFor(conversation) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new message is a new opening
    [conversation, params.message],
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
