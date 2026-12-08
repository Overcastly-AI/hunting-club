// Chat opened at the first unread: the thread scrolls to it and marks it for a moment; with unread
// in several conversations, a pick of them (oldest unread first); a segment with unread opens at
// its first unread.
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { FlatList } from 'react-native';

import { CHAT_DALE, fakeChatRadio, incomingText } from '../../test-utils/chatFixtures';
import { ChatRadioContext } from '../ChatRadio';
import { ChatScreen, MARK_MS, UNREAD_PICK_TITLE, type ChatOpening } from '../ChatScreen';
import { chatStore } from '../chatStore';
import { SEGMENT_LABELS, directConversation, groupConversation, type ChatItem } from '../model';
import { unreadStore } from '../unread';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));

const SAM = 0x3000;
const PARTY = groupConversation('party');
const DALE = directConversation(CHAT_DALE);
const SAM_THREAD = directConversation(SAM);

/** Fresh message ids for each test: the app's chat store is one for the whole run. */
let nextId = 1;
function arrive(conversation: ChatItem['conversation'], at: number, from = CHAT_DALE) {
  const item = incomingText(conversation, nextId++, at, from);
  chatStore.add(item);
  return item;
}

beforeEach(() => {
  jest.useFakeTimers();
  // Nothing unread from an earlier test.
  for (const { conversation } of unreadStore.list()) unreadStore.view(conversation);
  unreadStore.view(null);
});
afterEach(() => jest.useRealTimers());

async function chat(opening?: ChatOpening) {
  const radio = fakeChatRadio();
  radio.client.nodes.set(SAM, { num: SAM, user: { longName: 'Sam' } });
  await render(
    <ChatRadioContext.Provider value={radio}>
      <ChatScreen {...(opening ? { opening } : {})} />
    </ChatRadioContext.Provider>,
  );
}

const marked = () => screen.queryByTestId('chat-marked');

describe('Chat opened at a message', () => {
  it('scrolls to it and marks it for a moment', async () => {
    const scroll = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => {});
    const first = arrive(PARTY, 1_000);
    arrive(PARTY, 2_000);
    arrive(PARTY, 3_000);
    await chat({ group: 'party', focus: first.id });
    expect(marked()).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(0));
    // Newest first in the thread: the oldest of three is index 2.
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ index: 2, viewPosition: 0.5 }));
    await act(async () => jest.advanceTimersByTime(MARK_MS));
    expect(marked()).toBeNull();
    scroll.mockRestore();
  });
});

describe('the unread pick', () => {
  it('lists conversations with unread, oldest first, and opens one at its first unread', async () => {
    arrive(SAM_THREAD, 3_000, SAM);
    arrive(DALE, 1_000);
    arrive(DALE, 4_000);
    arrive(PARTY, 2_000);
    await chat({ pick: true });

    expect(screen.getByText(UNREAD_PICK_TITLE)).toBeTruthy();
    // Oldest unread first: Dale's thread (from 1 000), the party (2 000), Sam's (3 000).
    expect(
      screen.getAllByRole('button', { name: /unread$/ }).map((r) => r.props.accessibilityLabel),
    ).toEqual(['Dale, 2 unread', 'Party, 1 unread', 'Sam, 1 unread']);

    await fireEvent.press(screen.getByRole('button', { name: 'Dale, 2 unread' }));
    expect(screen.queryByText(UNREAD_PICK_TITLE)).toBeNull();
    expect(screen.getByRole('tab', { name: /^Direct/, selected: true })).toBeTruthy();
    expect(screen.getByTestId('chat-marked')).toBeTruthy();
  });
});

describe('Chat segments with unread', () => {
  it('show their count, and open at the first unread when one conversation has some', async () => {
    arrive(DALE, 1_000);
    await chat();
    expect(screen.getByRole('tab', { name: `${SEGMENT_LABELS.direct}, 1 unread` })).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: `${SEGMENT_LABELS.direct}, 1 unread` }));
    // Straight into Dale's thread (Back to people is there), at his message.
    expect(screen.getByRole('button', { name: /^Back to people/ })).toBeTruthy();
    expect(marked()).toBeTruthy();
  });

  it('list people with unread first, with their counts, when several do', async () => {
    arrive(SAM_THREAD, 1_000, SAM);
    arrive(DALE, 2_000);
    await chat({ group: 'party' });
    await fireEvent.press(screen.getByRole('tab', { name: `${SEGMENT_LABELS.direct}, 2 unread` }));
    const people = screen.getAllByRole('button', { name: /^(Sam|Dale)/ });
    expect(people.map((p) => p.props.accessibilityLabel)).toEqual([
      'Sam, 1 unread',
      'Dale, 1 unread',
    ]);
  });
});
