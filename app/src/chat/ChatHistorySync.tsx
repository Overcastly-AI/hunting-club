import { SENDER_CLOCK_SKEW_MS, type PartyView } from '@huntclub/core';
import { useContext, useEffect } from 'react';

import { sqliteChatHistory } from '../db/chatHistory';
import { sqliteChatReads } from '../db/chatReads';
import { PartyRadioContext } from '../party/PartyRadio';
import { chatStore } from './chatStore';
import { persistChat } from './history';
import { groupConversation } from './model';
import { unreadStore } from './unread';
import { useAppDatabase } from '../db/useAppDatabase';

const PARTY_CHAT = groupConversation('party');

/**
 * Mounted once with the radio, for the whole app run (onboarding too): loads saved chat history
 * and the conversations' read marks (unread counts) and keeps saving them, and forgets the party's chat, here and on the phone, when the hunter
 * leaves the party (PartyService 'left'): the next party never sees the last one's texts.
 *
 * At the start (once the saved party is back) the chat of a party left before (while the app was
 * killed, or with a build that kept it) goes too: all of it with no party now, else what was said
 * before the current party was joined. Party chat holds only the current party's after that.
 */
export function ChatHistorySync() {
  const db = useAppDatabase();
  const party = useContext(PartyRadioContext);
  useEffect(() => persistChat(chatStore, sqliteChatHistory(db)), [db]);
  useEffect(() => unreadStore.keep(sqliteChatReads(db)), [db]);
  useEffect(() => {
    if (!party) return;
    let live = true;
    void party.restored.then(
      (current) => {
        if (live) chatStore.forget(PARTY_CHAT, current ? partyChatSince(current) : undefined);
      },
      // The saved party could not be read: which party the chat was is not known, so it stays.
      () => undefined,
    );
    const offLeft = party.on('left', () => chatStore.forget(PARTY_CHAT));
    return () => {
      live = false;
      offLeft();
    };
  }, [party]);
  return null;
}

/**
 * Where the current party's chat starts: when we joined, less SENDER_CLOCK_SKEW_MS (a message's
 * time is the sender's or the radio's clock), so none of the party's own texts is taken for an
 * old party's.
 */
const partyChatSince = (party: Pick<PartyView, 'joinedAt'>) =>
  party.joinedAt - SENDER_CLOCK_SKEW_MS;
