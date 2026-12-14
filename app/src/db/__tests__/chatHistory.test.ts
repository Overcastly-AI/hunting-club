import {
  CHAT_HISTORY_LIMIT,
  chatItemId,
  createChatStore,
  directConversation,
  groupConversation,
  type ChatItem,
  type ShapeItem,
  type TextItem,
} from '../../chat/model';
import { SEND_PROBLEM_TEXT, deliveryFailed, deliveryText } from '../../chat/wording';
import { CREEK_ROUTE } from '../../test-utils/chatFixtures';
import { persistChat } from '../../chat/history';
import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import { sqliteChatHistory } from '../chatHistory';

const ME = 0x1000;
const DALE = 0x2000;
const party = groupConversation('party');

const received = (messageId: number, at: number, over: Partial<TextItem> = {}): TextItem => ({
  kind: 'text',
  id: chatItemId('text', DALE, messageId),
  from: DALE,
  messageId,
  conversation: party,
  fromName: 'Dale',
  mine: false,
  text: `Message ${messageId}`,
  at,
  ...over,
});

const mine = (messageId: number, at: number): TextItem => ({
  ...received(messageId, at),
  id: chatItemId('text', ME, messageId),
  from: ME,
  fromName: 'You',
  mine: true,
  packetId: messageId,
  sendState: 'sending',
  delivered: { to: 0, of: 2 },
});

const card: ChatItem = {
  kind: 'system',
  id: chatItemId('system', DALE, 5),
  from: DALE,
  messageId: 5,
  conversation: party,
  event: 'checkIn',
  fromName: 'Dale',
  at: 3,
  text: 'Dale checked in: On the move',
};

describe('sqliteChatHistory', () => {
  it('saves and loads texts and system cards, oldest first', async () => {
    const history = sqliteChatHistory(await createMigratedTestDatabase());
    const placed = received(7, 2, {
      conversation: directConversation(DALE),
      place: { kind: 'stand', name: 'Creek Stand' },
    });
    await history.add(card);
    await history.add(placed);
    await history.add(mine(9, 1));

    expect(await history.load()).toEqual([mine(9, 1), placed, card]);
  });

  it('keeps a zone-only card zone only (no pin after a restart)', async () => {
    const history = sqliteChatHistory(await createMigratedTestDatabase());
    const zoneOnly: ChatItem = {
      ...card,
      id: chatItemId('system', DALE, 6),
      messageId: 6,
      at: 4,
      event: 'harvest',
      text: 'Dale shared a harvest: Deer · Creek Bottom',
      zoneOnly: true,
    };
    await history.add(zoneOnly);
    await history.add(card);
    expect(await history.load()).toEqual([card, zoneOnly]);
  });

  it('keeps one row per (sender, message id)', async () => {
    const history = sqliteChatHistory(await createMigratedTestDatabase());
    await history.add(received(7, 1));
    await history.add(received(7, 1, { text: 'a relayed copy' }));
    expect(await history.load()).toEqual([received(7, 1)]);
  });

  it('saves our own text’s send state and delivery counts', async () => {
    const history = sqliteChatHistory(await createMigratedTestDatabase());
    await history.add(mine(9, 1));
    await history.update({ ...mine(9, 1), sendState: 'sent', delivered: { to: 1, of: 2 } });
    expect(await history.load()).toEqual([
      { ...mine(9, 1), sendState: 'sent', delivered: { to: 1, of: 2 } },
    ]);
  });
});

describe('sqliteChatHistory', () => {
  it('saves why our message failed, clears it on the next try, and reads back only known reasons', async () => {
    const db = await createMigratedTestDatabase();
    const history = sqliteChatHistory(db);
    const failed: TextItem = { ...mine(9, 1), sendState: 'failed', problem: 'peer-unknown' };
    await history.add(mine(9, 1));
    await history.update(failed);
    expect(await history.load()).toEqual([failed]);

    await history.update({ ...mine(9, 1), sendState: 'sending' });
    expect(await history.load()).toEqual([{ ...mine(9, 1), sendState: 'sending' }]);

    // A reason a newer app named: shown as the general "not sent" line.
    await history.update(failed);
    await db.runAsync(`UPDATE chat_messages SET send_problem = 'from-the-future'`);
    expect(await history.load()).toEqual([{ ...mine(9, 1), sendState: 'failed' }]);
  });

  it('keeps the newest messages of each conversation', async () => {
    const history = sqliteChatHistory(await createMigratedTestDatabase());
    await history.add(received(1, 0, { conversation: directConversation(DALE) }));
    for (let i = 0; i < CHAT_HISTORY_LIMIT + 3; i++) await history.add(received(100 + i, 10 + i));

    const loaded = await history.load();
    const partyItems = loaded.filter((i) => i.conversation === party);
    expect(partyItems).toHaveLength(CHAT_HISTORY_LIMIT);
    expect(partyItems[0]).toEqual(received(103, 13)); // the 3 oldest went
    expect(loaded.filter((i) => i.conversation !== party)).toHaveLength(1);
  });
});

const route: ShapeItem = {
  kind: 'shape',
  id: chatItemId('shape', ME, 0x2a2a2a2a),
  from: ME,
  messageId: 0x2a2a2a2a,
  conversation: directConversation(DALE),
  fromName: 'You',
  mine: true,
  shape: CREEK_ROUTE,
  at: 4,
  packetId: 501,
  sendState: 'sending',
  delivered: { to: 0, of: 1 },
};

describe('sqliteChatHistory shapes', () => {
  it('keeps a shared shape with its conversation, label, points and delivery', async () => {
    const history = sqliteChatHistory(await createMigratedTestDatabase());
    const { label: _label, ...unlabelled } = CREEK_ROUTE;
    const pin: ShapeItem = {
      ...route,
      id: chatItemId('shape', DALE, 3),
      from: DALE,
      messageId: 3,
      fromName: 'Dale',
      mine: false,
      shape: unlabelled,
      at: 5,
    };
    delete pin.packetId;
    delete pin.sendState;
    delete pin.delivered;
    await history.add(route);
    await history.add(pin);
    await history.update({ ...route, sendState: 'sent', delivered: { to: 1, of: 1 } });

    // The packet a shape went out in is not kept: its receipts follow its message id.
    const { packetId: _packet, ...saved } = route;
    expect(await history.load()).toEqual([
      { ...saved, sendState: 'sent', delivered: { to: 1, of: 1 } },
      pin,
    ]);
  });

  it('keeps a text and a shape with the same message id apart', async () => {
    const history = sqliteChatHistory(await createMigratedTestDatabase());
    await history.add(mine(route.messageId, 1));
    await history.add(route);
    expect((await history.load()).map((i) => i.kind)).toEqual(['text', 'shape']);
  });
});

describe('persistChat', () => {
  it('restores history on start and saves new messages and receipts', async () => {
    const db = await createMigratedTestDatabase();
    const first = createChatStore();
    const stopFirst = persistChat(first, sqliteChatHistory(db));
    first.add(received(7, 1));
    first.add(mine(9, 2));
    first.updateMine('packetId', 9, { sendState: 'sent', delivered: { to: 1, of: 2 } });
    first.add(mine(10, 3)); // still sending when the app closes
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopFirst();

    // Next app start: messages arrive before the saved history has loaded,
    // one of them a relayed copy of a saved message.
    const next = createChatStore();
    next.add(received(7, 1));
    next.add(received(11, 4));
    const stopNext = persistChat(next, sqliteChatHistory(db));
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopNext();

    const expected = [
      received(7, 1),
      { ...mine(9, 2), sendState: 'sent', delivered: { to: 1, of: 2 } },
      { ...mine(10, 3), sendState: 'failed' }, // its result was lost with the app
      received(11, 4),
    ];
    expect(next.getSnapshot()).toEqual(expected);

    // And the early arrival was saved too.
    const third = createChatStore();
    persistChat(third, sqliteChatHistory(db));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(third.getSnapshot()).toEqual(expected);
  });
});

describe('persistChat', () => {
  it('shows the same plain-words reason and Try again after a restart', async () => {
    const db = await createMigratedTestDatabase();
    const first = createChatStore();
    const stopFirst = persistChat(first, sqliteChatHistory(db));
    const dm = { ...mine(9, 1), conversation: directConversation(DALE) };
    first.add(dm);
    first.updateMine('packetId', 9, { sendState: 'failed', problem: 'peer-does-not-know-us' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopFirst();

    const next = createChatStore();
    const stopNext = persistChat(next, sqliteChatHistory(db));
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopNext();
    const [restored] = next.getSnapshot();
    expect(restored).toEqual({ ...dm, sendState: 'failed', problem: 'peer-does-not-know-us' });
    const item = restored as TextItem;
    expect(deliveryText(item)).toBe(SEND_PROBLEM_TEXT['peer-does-not-know-us'].direct);
    expect(deliveryFailed(item)).toBe(true);
  });

  it('forgets a left party’s chat on the phone too; the saved history never brings it back', async () => {
    const db = await createMigratedTestDatabase();
    const first = createChatStore();
    const stopFirst = persistChat(first, sqliteChatHistory(db));
    const dm = { ...received(8, 2), conversation: directConversation(DALE) };
    first.add(received(7, 1));
    first.add(dm);
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopFirst();

    // Next app start: the party is left before the saved history has loaded.
    const next = createChatStore();
    const stopNext = persistChat(next, sqliteChatHistory(db));
    next.forget(party);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(next.getSnapshot()).toEqual([dm]);
    // The next party's first text is kept as usual.
    next.add(received(12, 5));
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopNext();

    const third = createChatStore();
    persistChat(third, sqliteChatHistory(db));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(third.getSnapshot()).toEqual([dm, received(12, 5)]);
  });
});

describe('persistChat', () => {
  it('forgets only what an old party said (before the current party was joined), on the phone too', async () => {
    const db = await createMigratedTestDatabase();
    const first = createChatStore();
    const stopFirst = persistChat(first, sqliteChatHistory(db));
    first.add(received(7, 1));
    first.add(received(8, 5));
    await new Promise((resolve) => setTimeout(resolve, 0));
    stopFirst();

    // Next start, before the saved history has loaded.
    const next = createChatStore();
    const stopNext = persistChat(next, sqliteChatHistory(db));
    next.forget(party, 3);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(next.getSnapshot()).toEqual([received(8, 5)]);
    stopNext();

    const third = createChatStore();
    persistChat(third, sqliteChatHistory(db));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(third.getSnapshot()).toEqual([received(8, 5)]);
  });
});
