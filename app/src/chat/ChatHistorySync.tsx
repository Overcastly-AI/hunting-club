import { useContext, useEffect } from 'react';

import { sqliteChatHistory } from '../db/chatHistory';
import { PartyRadioContext } from '../party/PartyRadio';
import { chatStore } from './chatStore';
import { persistChat } from './history';
import { groupConversation } from './model';
import { useAppDatabase } from '../db/useAppDatabase';

/**
 * Mounted once with the radio, for the whole app run (onboarding too): loads saved chat history
 * and keeps saving it, and forgets the party's chat, here and on the phone, when the hunter
 * leaves the party (PartyService 'left'): the next party never sees the last one's texts.
 */
export function ChatHistorySync() {
  const db = useAppDatabase();
  const party = useContext(PartyRadioContext);
  useEffect(() => persistChat(chatStore, sqliteChatHistory(db)), [db]);
  useEffect(() => party?.on('left', () => chatStore.forget(groupConversation('party'))), [party]);
  return null;
}
