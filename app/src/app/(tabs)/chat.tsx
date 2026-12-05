import { useLocalSearchParams } from 'expo-router';

import { ChatScreen } from '../../chat/ChatScreen';
import { screenshotMode } from '../../screenshot';
import { SHOT_PARAM } from '../../screenshot/shotParam';

export default function ChatTab() {
  // The shot param is read only by the dev-only screenshot mode (null in every other build).
  const params = useLocalSearchParams<{ [SHOT_PARAM]?: string }>();
  return <ChatScreen {...screenshotMode?.chatProps(params[SHOT_PARAM])} />;
}
