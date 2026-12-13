import { useContext, useEffect } from 'react';

import { ChatRadioContext } from './ChatRadio';
import { connectChat } from './chatReceive';
import { chatStore } from './chatStore';

/**
 * Mounted once over the tabs: feeds messages in whichever tab is open. Saved history is
 * ChatHistorySync's (with the radio, for the whole app run).
 */
export function ChatConnector() {
  const radio = useContext(ChatRadioContext);
  useEffect(() => (radio ? connectChat(radio, chatStore) : undefined), [radio]);
  return null;
}
