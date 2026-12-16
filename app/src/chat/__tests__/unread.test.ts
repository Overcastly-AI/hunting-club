// Where tapping unread goes: the oldest unread message's conversation, or a pick between them.
import { CHAT_DALE, incomingText } from '../../test-utils/chatFixtures';
import { fakeAway } from '../../test-utils/fakeAway';
import {
  conversationSegment,
  createChatStore,
  directConversation,
  groupConversation,
} from '../model';
import {
  CHAT_ROUTE,
  chatHref,
  chatHrefConversation,
  conversationParam,
  directChatHref,
  unreadHref,
} from '../routes';
import { createUnreadStore, firstUnreadIn, unreadTarget, type UnreadConversation } from '../unread';

const CLUB = groupConversation('club');
const PARTY = groupConversation('party');
const DALE = directConversation(CHAT_DALE);
const SAM = directConversation(0x3000);

function setup() {
  const chat = createChatStore();
  const unread = createUnreadStore(chat, fakeAway(false));
  return { chat, unread };
}

const entry = (
  conversation: UnreadConversation['conversation'],
  count: number,
  firstAt: number,
): UnreadConversation => ({ conversation, count, firstId: `first:${conversation}`, firstAt });

describe('the unread store’s first unread', () => {
  it('keeps each conversation’s oldest unread message and lists the oldest first', () => {
    const { chat, unread } = setup();
    chat.add(incomingText(DALE, 1, 300));
    chat.add(incomingText(CLUB, 2, 100));
    chat.add(incomingText(CLUB, 3, 400));
    // Heard late, but sent before the club's first: it is the first now.
    chat.add(incomingText(CLUB, 4, 50));
    expect(unread.list()).toEqual([
      { conversation: CLUB, count: 3, firstId: 'text:8192:4', firstAt: 50 },
      { conversation: DALE, count: 1, firstId: 'text:8192:1', firstAt: 300 },
    ]);
    expect(unread.total()).toBe(4);
  });

  it('drops a conversation once it is shown, and hands back the same list until it changes', () => {
    const { chat, unread } = setup();
    chat.add(incomingText(DALE, 1, 300));
    chat.add(incomingText(CLUB, 2, 100));
    const before = unread.list();
    expect(unread.list()).toBe(before);
    unread.view(CLUB);
    expect(unread.list()).toEqual([expect.objectContaining({ conversation: DALE })]);
    expect(unread.list()).not.toBe(before);
  });

  it('drops a party left (its chat forgotten), and nothing else', () => {
    const { chat, unread } = setup();
    chat.add(incomingText(PARTY, 1, 100));
    chat.add(incomingText(DALE, 2, 300));
    chat.forget(PARTY);
    expect(chat.getSnapshot().map((i) => i.conversation)).toEqual([DALE]);
    expect(unread.list()).toEqual([expect.objectContaining({ conversation: DALE, count: 1 })]);
    expect(unread.total()).toBe(1);
  });
});

describe('the unread store’s first unread', () => {
  it('forgetting only an old party’s chat keeps the party’s newer texts, and their unread', () => {
    const { chat, unread } = setup();
    chat.add(incomingText(PARTY, 1, 100));
    chat.add(incomingText(PARTY, 2, 300));
    chat.forget(PARTY, 200);
    expect(chat.getSnapshot().map((i) => i.at)).toEqual([300]);
    // The old party's text went; the newer one is still unread, and now the first.
    expect(unread.list()).toEqual([
      { conversation: PARTY, count: 1, firstId: 'text:8192:2', firstAt: 300 },
    ]);
    chat.add(incomingText(PARTY, 3, 400));
    chat.forget(PARTY, 200);
    expect(unread.list()).toEqual([expect.objectContaining({ conversation: PARTY, count: 2 })]);
  });
});

describe('unreadTarget', () => {
  it('is nowhere new with nothing unread', () => {
    expect(unreadTarget([])).toEqual({ kind: 'none' });
  });

  it('opens the one conversation at its first unread message', () => {
    expect(unreadTarget([entry(DALE, 2, 10)])).toEqual({
      kind: 'open',
      conversation: DALE,
      message: `first:${DALE}`,
    });
  });

  it('offers a pick, oldest unread first, when several conversations have unread', () => {
    const target = unreadTarget([entry(DALE, 1, 30), entry(CLUB, 5, 10), entry(SAM, 2, 20)]);
    expect(target.kind === 'pick' && target.choices.map((c) => c.conversation)).toEqual([
      CLUB,
      SAM,
      DALE,
    ]);
  });

  it('narrows to a Chat segment: one direct thread opens, several are a pick', () => {
    const direct = (c: UnreadConversation['conversation']) => conversationSegment(c) === 'direct';
    expect(unreadTarget([entry(CLUB, 1, 1), entry(DALE, 1, 2)], direct)).toEqual(
      expect.objectContaining({ kind: 'open', conversation: DALE }),
    );
    expect(unreadTarget([entry(CLUB, 1, 1), entry(DALE, 1, 3), entry(SAM, 1, 2)], direct)).toEqual(
      expect.objectContaining({ kind: 'pick' }),
    );
    expect(unreadTarget([entry(DALE, 1, 2)], (c) => c === PARTY)).toEqual({ kind: 'none' });
  });

  it('opens a notice’s conversation at its first unread, else at the notice’s own message', () => {
    const list = [entry(CLUB, 3, 1), entry(DALE, 1, 2)];
    expect(firstUnreadIn(list, DALE, 'text:8192:9')).toBe(`first:${DALE}`);
    expect(firstUnreadIn(list, PARTY, 'text:8192:9')).toBe('text:8192:9');
    expect(firstUnreadIn([], PARTY)).toBeUndefined();
  });
});

describe('unreadHref', () => {
  it('links the Chat tab to the first unread, the pick, or nowhere new', () => {
    expect(unreadHref({ kind: 'none' }, 1)).toBeUndefined();
    expect(unreadHref({ kind: 'open', conversation: DALE, message: 'text:8192:1' }, 1)).toBe(
      chatHref(DALE, 'text:8192:1'),
    );
    expect(unreadHref({ kind: 'pick', choices: [] }, 42)).toBe(`${CHAT_ROUTE}?pick=42`);
  });

  it("opens a hunter's direct thread for Message Dale B. (an occupied zone), new on each tap", () => {
    const params = new URLSearchParams(directChatHref(CHAT_DALE, 7).split('?')[1]);
    expect(conversationParam(params.get('conversation') ?? undefined)).toBe(DALE);
    expect(directChatHref(CHAT_DALE, 8)).not.toBe(directChatHref(CHAT_DALE, 7));
  });

  it('round-trips the conversation it links to', () => {
    const href = chatHref(DALE, 'text:8192:1');
    const params = new URLSearchParams(href.split('?')[1]);
    expect(conversationParam(params.get('conversation') ?? undefined)).toBe(DALE);
    expect(params.get('message')).toBe('text:8192:1');
    // A posted notice's link says its conversation (withdrawing an old party's notices).
    expect([PARTY, CLUB, DALE].map((c) => chatHrefConversation(chatHref(c, 'm')))).toEqual([
      PARTY,
      CLUB,
      DALE,
    ]);
    expect(chatHrefConversation('/')).toBeUndefined();
    expect(chatHrefConversation(`${CHAT_ROUTE}?pick=4`)).toBeUndefined();
    expect(chatHrefConversation(`${CHAT_ROUTE}?conversation=%E0%A4%A`)).toBeUndefined();
    expect(chatHrefConversation(undefined)).toBeUndefined();
  });

  it('puts each conversation in its Chat segment', () => {
    expect([CLUB, PARTY, DALE].map(conversationSegment)).toEqual(['club', 'party', 'direct']);
  });
});
