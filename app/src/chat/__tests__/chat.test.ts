import type { CheckInBoard, DeliveryTracker } from '@huntclub/core';
import {
  AppMessageType,
  CheckInMode,
  LOCATION_SHARE_CODES,
  SHARED_SHAPE_LIMITS,
  SharedShapeKind,
  TEXT_MAX_BYTES,
  type AppMessage,
  type MeshClient,
} from '@huntclub/mesh';

import {
  CHAT_DALE as DALE,
  CHAT_ME as ME,
  CREEK_ROUTE as ROUTE,
  fakeChatRadio,
} from '../../test-utils/chatFixtures';
import { NOW } from '../../test-utils/mapFixtures';
import { ChatSendError, retryChat, sendChat, sendShape, type ChatRadio } from '../ChatRadio';
import { connectChat } from '../chatReceive';
import { createShapeOverlayStore } from '../shapeOverlay';
import { previewPoints, SHAPE_PROBLEMS, shapeSummary } from '../shapes';
import {
  CHAT_HISTORY_LIMIT,
  chatSegments,
  conversationItems,
  createChatStore,
  directConversation,
  directPeers,
  groupConversation,
  type ChatItem,
} from '../model';
import {
  NOT_SENT,
  SEND_PROBLEM_TEXT,
  TOO_LONG_FOR_RADIO,
  bubbleLabel,
  charactersLeft,
  deliveryText,
  systemCardText,
} from '../wording';

// Compile-time checks: what RadioProvider will pass fits ChatRadio.
type Fits<T, U extends T> = U;
export type ClientFits = Fits<ChatRadio['client'], MeshClient>;
export type DeliveryFits = Fits<ChatRadio['delivery'], DeliveryTracker>;
export type BoardFits = Fits<ChatRadio['board'], CheckInBoard>;

const party = groupConversation('party');

const text = (
  over: Partial<Extract<ChatItem, { kind: 'text' }>> = {},
): Extract<ChatItem, { kind: 'text' }> => ({
  kind: 'text',
  id: 't1',
  messageId: 1,
  conversation: party,
  from: DALE,
  fromName: 'Dale',
  mine: false,
  text: 'Seeing deer',
  at: NOW,
  ...over,
});

describe('chat model', () => {
  it('offers Party and Direct free, and Whole Club for clubs', () => {
    expect(chatSegments(false)).toEqual(['party', 'direct']);
    expect(chatSegments(true)).toEqual(['club', 'direct']);
    // A club shows Party only while a party exists inside it (its channel is on the radio).
    expect(chatSegments(true, true)).toEqual(['club', 'party', 'direct']);
  });

  it('drops duplicates, keeps conversations apart and caps history', () => {
    const store = createChatStore();
    store.add(text({ id: 'a' }));
    store.add(text({ id: 'a' }));
    store.add(text({ id: 'd', conversation: directConversation(DALE), at: NOW + 5 }));
    expect(conversationItems(store.getSnapshot(), party).map((i) => i.id)).toEqual(['a']);
    expect(directPeers(store.getSnapshot())).toEqual([{ node: DALE, lastAt: NOW + 5 }]);

    for (let i = 0; i < CHAT_HISTORY_LIMIT + 5; i++) store.add(text({ id: `m${i}`, at: NOW + i }));
    const kept = conversationItems(store.getSnapshot(), party);
    expect(kept).toHaveLength(CHAT_HISTORY_LIMIT);
    expect(kept[kept.length - 1]?.id).toBe(`m${CHAT_HISTORY_LIMIT + 4}`);
    expect(conversationItems(store.getSnapshot(), directConversation(DALE))).toHaveLength(1);
  });
});

describe('chat wording', () => {
  it('writes system cards for check-ins, help and harvests', () => {
    expect(
      systemCardText('checkIn', 'Dale', { place: { kind: 'stand', name: 'Creek Stand' } }),
    ).toBe('Dale checked in at Creek Stand');
    expect(systemCardText('checkIn', 'Sam', { place: { kind: 'moving' } })).toBe(
      'Sam checked in: On the move',
    );
    expect(systemCardText('checkOut', 'Dale')).toBe('Dale checked out');
    expect(systemCardText('help', 'Dale')).toBe('Dale asked for a hand');
    expect(systemCardText('harvest', 'Dale', { species: 'deer' })).toBe(
      'Dale shared a harvest: deer',
    );
  });

  it("counts down the radio's limit in bytes: an emoji takes four, as on the air", () => {
    const { group, direct } = TEXT_MAX_BYTES;
    expect(charactersLeft('')).toEqual({ left: group, over: false, text: `0 of ${group}` });
    expect(charactersLeft('Seeing deer').text).toBe(`11 of ${group}`);
    expect(charactersLeft('🦌🦌').left).toBe(group - 8);
    expect(charactersLeft('a'.repeat(group + 3))).toEqual({
      left: -3,
      over: true,
      text: 'Too long for the radio: 3 over',
    });
    // A direct message is measured against its own limit (never more than a group's).
    expect(direct).toBeLessThanOrEqual(group);
    expect(charactersLeft('a'.repeat(direct), true).over).toBe(false);
    expect(charactersLeft('a'.repeat(direct + 1), true).over).toBe(true);
  });

  it('shows delivery under our own messages only', () => {
    expect(deliveryText(text())).toBeUndefined();
    expect(
      deliveryText(text({ mine: true, sendState: 'sending', delivered: { to: 0, of: 0 } })),
    ).toBe('Sending…');
    expect(deliveryText(text({ mine: true, sendState: 'sent', delivered: { to: 2, of: 3 } }))).toBe(
      'Delivered to 2 of 3',
    );
    expect(deliveryText(text({ mine: true, sendState: 'failed' }))).toBe(
      'Not sent. Check your radio.',
    );
  });
});

describe('chat wording', () => {
  it('shows "Sending…" until the radio has sent a group message, then who has it', () => {
    const mine = { mine: true, delivered: { to: 0, of: 2 } } as const;
    expect(deliveryText(text({ ...mine, sendState: 'sending' }))).toBe('Sending…');
    expect(deliveryText(text({ ...mine, sendState: 'sent' }))).toBe('Delivered to 0 of 2');
  });

  it('never says more got it than should have: a radio first heard by its receipt counts', () => {
    const mine = { mine: true, sendState: 'sent' } as const;
    expect(deliveryText(text({ ...mine, delivered: { to: 3, of: 2 } }))).toBe(
      'Delivered to 3 of 3',
    );
    // Nobody heard on the channel when it went out, then one receipt.
    expect(deliveryText(text({ ...mine, delivered: { to: 0, of: 0 } }))).toBe('Sent');
    expect(deliveryText(text({ ...mine, delivered: { to: 1, of: 0 } }))).toBe(
      'Delivered to 1 of 1',
    );
  });

  it('shows a direct message as sending, sent, then delivered once the other radio has it', () => {
    const dm = { mine: true, conversation: directConversation(DALE) } as const;
    const none = { to: 0, of: 1 };
    expect(deliveryText(text({ ...dm, sendState: 'sending', delivered: none }))).toBe('Sending…');
    expect(deliveryText(text({ ...dm, sendState: 'sent', delivered: none }))).toBe('Sent');
    expect(deliveryText(text({ ...dm, sendState: 'sent', delivered: { to: 1, of: 1 } }))).toBe(
      'Delivered',
    );
  });
});

describe('chat wording', () => {
  it('says why a message failed, in plain words, without channel or key jargon', () => {
    const dm = { mine: true, sendState: 'failed', conversation: directConversation(DALE) } as const;
    expect(deliveryText(text({ ...dm, problem: 'peer-unknown' }))).toBe(
      'Not delivered yet. Your radio is still getting to know theirs and will send it then.',
    );
    expect(deliveryText(text({ ...dm, problem: 'no-answer' }))).toBe(
      'Not delivered. No answer from their radio. They may be out of range.',
    );
    expect(deliveryText(text({ ...dm }))).toBe(NOT_SENT);
    // A receipt proves it arrived even when the radio's own ack was lost.
    expect(deliveryText(text({ ...dm, problem: 'no-answer', delivered: { to: 1, of: 1 } }))).toBe(
      'Delivered',
    );
    expect(
      deliveryText(text({ mine: true, sendState: 'failed', delivered: { to: 1, of: 2 } })),
    ).toBe('Delivered to 1 of 2');
    expect(deliveryText(text({ mine: true, sendState: 'failed', problem: 'busy' }))).toBe(
      'Not sent. Your radio is busy. Try again in a moment.',
    );
    for (const words of Object.values(SEND_PROBLEM_TEXT).flatMap((t) => [t.direct, t.group])) {
      expect(words).not.toMatch(/channel|key|PKI|encrypt|node/i);
    }
  });

  it('reads a bubble with sender, place, time and text', () => {
    expect(bubbleLabel(text({ place: { kind: 'stand', name: 'Creek Stand' } }), '6:52 AM')).toBe(
      'Dale, Creek Stand, 6:52 AM: Seeing deer',
    );
  });
});

function setup() {
  const radio = fakeChatRadio({ checkIn: { node: DALE, mode: CheckInMode.Stand, standId: 7 } });
  const store = createChatStore();
  const stop = connectChat(radio, store, () => NOW);
  return { radio, client: radio.client, delivery: radio.delivery, store, stop };
}

const meta = { packetId: 7, to: 0, channel: 0, rxTime: 0, rxSnr: 0 };
const PIN = { lat: 46.358, lon: -94.2 };

describe('connectChat', () => {
  it('puts party and direct texts in their conversations with the sender’s place', () => {
    const { client, store } = setup();
    client.fire('text', { ...meta, from: DALE, text: 'Seeing deer', isDirect: false });
    client.fire('text', {
      ...meta,
      packetId: 8,
      from: DALE,
      text: 'Coming to you',
      isDirect: true,
    });
    client.fire('text', { ...meta, packetId: 9, from: ME, text: 'echo', isDirect: false });
    expect(conversationItems(store.getSnapshot(), party)).toEqual([
      text({ id: `text:${DALE}:7`, messageId: 7, place: { kind: 'stand', name: 'Creek Stand' } }),
    ]);
    expect(
      conversationItems(store.getSnapshot(), directConversation(DALE)).map(
        (i) => i.kind === 'text' && i.text,
      ),
    ).toEqual(['Coming to you']);
  });
});

describe('connectChat', () => {
  it('names a zone-only hunter’s zone on their harvest and check-in cards, never a spot', () => {
    const { radio, client, store } = setup();
    (radio as ChatRadio).names = { stand: () => 'Creek Stand', zone: () => 'Creek Bottom' };
    const hear = (message: AppMessage) =>
      client.fire('appMessage', { ...meta, from: message.sender, message });
    const zone = { propertyId: 2, zoneId: 9, share: LOCATION_SHARE_CODES.zone };
    hear({ type: AppMessageType.CheckIn, id: 1, sender: DALE, mode: CheckInMode.Stand, ...zone });
    hear({ type: AppMessageType.HarvestShare, id: 2, sender: DALE, species: 'Deer', ...zone });
    hear({
      type: AppMessageType.HarvestShare,
      id: 3,
      sender: DALE,
      species: 'Turkey',
      mode: CheckInMode.Moving,
      propertyId: 2,
      share: LOCATION_SHARE_CODES.zone,
    });
    // Under Exact, as before.
    hear({ type: AppMessageType.HarvestShare, id: 4, sender: DALE, species: 'Hog', pin: PIN });
    expect(
      store.getSnapshot().map((i) => i.kind === 'system' && [i.text, i.zoneOnly ?? false]),
    ).toEqual([
      ['Dale checked in: Creek Bottom', true],
      ['Dale shared a harvest: Deer · Creek Bottom', true],
      ['Dale shared a harvest: Turkey · On the property', true],
      ['Dale shared a harvest: Hog', false],
    ]);
  });

  it('adds system cards for check-ins, help and shared harvests', () => {
    const { client, store } = setup();
    const hear = (message: AppMessage) =>
      client.fire('appMessage', { ...meta, from: message.sender, message });
    hear({ type: AppMessageType.CheckIn, id: 1, sender: DALE, time: 0, mode: CheckInMode.Moving });
    hear({ type: AppMessageType.HelpRequest, id: 2, sender: DALE, time: 0 });
    hear({ type: AppMessageType.HarvestShare, id: 3, sender: DALE, time: 0, species: 'deer' });
    hear({ type: AppMessageType.Receipt, id: 4, sender: DALE, time: 0, ackedId: 1 });
    hear({ type: AppMessageType.CheckOut, id: 5, sender: ME, time: 0, checkInId: 1 });
    expect(store.getSnapshot().map((i) => i.kind === 'system' && i.text)).toEqual([
      'Dale checked in: On the move',
      'Dale asked for a hand',
      'Dale shared a harvest: deer',
    ]);
  });
});

describe('sendChat', () => {
  it('sends to the party channel, tracks receipts and shows "Delivered to N of M"', async () => {
    const { radio, client, delivery, store } = setup();
    const item = sendChat(radio, store, party, '  All quiet  ', () => NOW);
    expect(client.sent).toEqual([{ text: 'All quiet', opts: { channel: 0 } }]);
    expect(delivery.tracked).toEqual([[101, 2]]);
    expect(item).toMatchObject({ mine: true, sendState: 'sending', delivered: { to: 0, of: 2 } });

    await Promise.resolve();
    delivery.fire({ id: 101, deliveredTo: [DALE], expected: 2 });
    const [sent] = store.getSnapshot();
    expect(sent && sent.kind === 'text' && deliveryText(sent)).toBe('Delivered to 1 of 2');
  });

  it('sends direct messages to one node and reports a failed send', async () => {
    const { radio, client, store } = setup();
    client.results = [{ status: 'timeout' }];
    sendChat(radio, store, directConversation(DALE), 'Coming to you');
    expect(client.sent[0]?.opts).toEqual({ to: DALE, wantAck: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(store.getSnapshot()[0]).toMatchObject({ sendState: 'failed' });
  });

  it('shows a direct message delivered on the other radio’s own ack, without waiting for a receipt', async () => {
    const { radio, client, store } = setup();
    client.results = [{ status: 'acked', by: DALE, implicit: false }];
    sendChat(radio, store, directConversation(DALE), 'Coming to you');
    await Promise.resolve();
    const [sent] = store.getSnapshot();
    expect(sent).toMatchObject({ sendState: 'sent', delivered: { to: 1, of: 1 } });
    expect(sent?.kind === 'text' && deliveryText(sent)).toBe('Delivered');
  });

  it('does not call a direct message delivered when only a relay was heard passing it on', async () => {
    const { radio, client, store } = setup();
    client.results = [{ status: 'acked', by: ME, implicit: true }];
    sendChat(radio, store, directConversation(DALE), 'Coming to you');
    await Promise.resolve();
    const [sent] = store.getSnapshot();
    expect(sent?.kind === 'text' && deliveryText(sent)).toBe('Sent');
  });
});

describe('sendChat', () => {
  it('keeps the radio’s reason for a failed send, and a cancelled send is not sent', async () => {
    const { radio, client, store } = setup();
    client.results = [
      { status: 'failed', code: 5, reason: 'MAX_RETRANSMIT', problem: 'no-answer' },
      { status: 'cancelled' },
    ];
    sendChat(radio, store, directConversation(DALE), 'one');
    sendChat(radio, store, party, 'two');
    await Promise.resolve();
    const [one, two] = store.getSnapshot();
    expect(one).toMatchObject({ sendState: 'failed', problem: 'no-answer' });
    expect(two).toMatchObject({ sendState: 'failed' });
    expect(two).not.toHaveProperty('problem');
    expect(two?.kind === 'text' && deliveryText(two)).toBe(NOT_SENT);
  });

  it('when our radio does not know theirs yet: asks for their node info, and sends again once it arrives', async () => {
    const { radio, client, store } = setup();
    client.keys.clear();
    client.results = [
      { status: 'failed', code: 39, reason: 'PKI_SEND_FAIL_PUBLIC_KEY', problem: 'peer-unknown' },
      { status: 'acked', by: DALE, implicit: false },
    ];
    const item = sendChat(radio, store, directConversation(DALE), 'Coming to you');
    await Promise.resolve();
    expect(store.getSnapshot()[0]).toMatchObject({ sendState: 'failed', problem: 'peer-unknown' });
    expect(client.nodeInfoRequests).toEqual([DALE]);

    // Node info without a key (or from someone else) changes nothing.
    client.fire('nodeinfo', { node: { num: DALE } });
    expect(client.sent).toHaveLength(1);
    client.keys.add(DALE);
    client.fire('nodeinfo', { node: { num: DALE } });
    client.fire('nodeinfo', { node: { num: DALE } });
    expect(client.sent.map((s) => s.text)).toEqual(['Coming to you', 'Coming to you']);
    // Under the first try's packet id, so Dale's phone shows it once whichever try reached it.
    expect(client.sent[1]?.opts).toEqual({ to: DALE, wantAck: true, id: item.messageId });
    const [again] = store.getSnapshot();
    expect(again).toMatchObject({ id: item.id, sendState: 'sending', packetId: 101 });
    expect(again).not.toHaveProperty('problem');
    await Promise.resolve();
    expect(store.getSnapshot()[0]).toMatchObject({
      sendState: 'sent',
      delivered: { to: 1, of: 1 },
    });
  });
});

describe('sendChat', () => {
  it('Try again sends a failed group text under its first packet id and keeps counting receipts for it', async () => {
    const { radio, client, delivery, store } = setup();
    client.results = [
      { status: 'failed', code: 38, reason: 'RATE_LIMIT_EXCEEDED', problem: 'busy' },
      { status: 'sent' },
    ];
    const item = sendChat(radio, store, party, 'All quiet', () => NOW);
    await Promise.resolve();
    const failed = store.getSnapshot()[0]!;
    expect(failed.kind === 'text' && deliveryText(failed)).toBe(SEND_PROBLEM_TEXT.busy.group);

    retryChat(radio, store, failed as Extract<ChatItem, { kind: 'text' }>);
    // A plain stock text again, under the same packet id: phones that have it drop the copy.
    expect(client.sent[1]).toEqual({ text: 'All quiet', opts: { channel: 0, id: 101 } });
    expect(delivery.tracked).toEqual([
      [101, 2],
      [101, 2],
    ]);
    await Promise.resolve();
    delivery.fire({ id: 101, deliveredTo: [DALE], expected: 2 });
    const [sent] = store.getSnapshot();
    expect(sent).toMatchObject({ id: item.id, messageId: 101, packetId: 101 });
    expect(sent?.kind === 'text' && deliveryText(sent)).toBe('Delivered to 1 of 2');
  });

  it('Try again does nothing for a message that has not failed', () => {
    const { radio, client, store } = setup();
    const item = sendChat(radio, store, party, 'All quiet');
    retryChat(radio, store, item as Extract<ChatItem, { kind: 'text' }>);
    expect(client.sent).toHaveLength(1);
  });

  it('refuses empty and over-long messages', () => {
    const { radio, store } = setup();
    expect(() => sendChat(radio, store, party, '   ')).toThrow(ChatSendError);
    expect(() => sendChat(radio, store, party, 'a'.repeat(TEXT_MAX_BYTES.group + 1))).toThrow(
      TOO_LONG_FOR_RADIO,
    );
    // Few characters, too many bytes: 60 emoji are 240 bytes, over what the radio takes.
    expect(() => sendChat(radio, store, party, '🦌'.repeat(60))).toThrow(TOO_LONG_FOR_RADIO);
    const dm = directConversation(DALE);
    expect(() => sendChat(radio, store, dm, 'a'.repeat(TEXT_MAX_BYTES.direct + 1))).toThrow(
      TOO_LONG_FOR_RADIO,
    );
    expect(sendChat(radio, store, dm, 'a'.repeat(TEXT_MAX_BYTES.direct))).toMatchObject({
      kind: 'text',
    });
  });
});

const MESSAGE_ID = 0x2a2a2a2a;

describe('shapes in direct messages', () => {
  it('sends a shape to the one hunter of the thread, like a direct text, and tracks it', async () => {
    const { radio, client, delivery, store } = setup();
    const item = sendShape(radio, store, directConversation(DALE), ROUTE, () => NOW);
    expect(client.sentApp).toEqual([
      {
        message: {
          type: AppMessageType.SharedShape,
          id: MESSAGE_ID,
          sender: ME,
          time: Math.floor(NOW / 1000),
          shape: SharedShapeKind.Line,
          label: 'Drag out this way',
          points: ROUTE.points,
        },
        opts: { to: DALE, wantAck: true },
      },
    ]);
    // Receipts name the app message id; the radio's result names the packet.
    expect(delivery.tracked).toEqual([[MESSAGE_ID, 1]]);
    expect(item).toMatchObject({
      kind: 'shape',
      mine: true,
      packetId: 501,
      sendState: 'sending',
      conversation: directConversation(DALE),
    });
    await Promise.resolve();
    expect(store.getSnapshot()[0]).toMatchObject({ sendState: 'sent' });
    delivery.fire({ id: MESSAGE_ID, deliveredTo: [DALE], expected: 1 });
    const [sent] = store.getSnapshot();
    expect(sent && sent.kind === 'shape' && deliveryText(sent)).toBe('Delivered');
  });
});

describe('shapes in direct messages', () => {
  it('Try again sends a failed shape under the same message id, so the other phone shows it once', async () => {
    const { radio, client, delivery, store } = setup();
    client.results = [{ status: 'timeout' }, { status: 'acked', by: DALE, implicit: false }];
    sendShape(radio, store, directConversation(DALE), ROUTE, () => NOW);
    await Promise.resolve();
    const failed = store.getSnapshot()[0]!;
    expect(failed).toMatchObject({ sendState: 'failed', problem: 'no-answer' });

    retryChat(radio, store, failed as Extract<ChatItem, { kind: 'shape' }>);
    expect(client.sentApp.map((s) => s.message)).toEqual([
      client.sentApp[0]!.message,
      client.sentApp[0]!.message,
    ]);
    expect(client.sentApp[1]?.opts).toEqual({ to: DALE, wantAck: true, id: 501 });
    expect(delivery.tracked).toEqual([
      [MESSAGE_ID, 1],
      [MESSAGE_ID, 1],
    ]);
    await Promise.resolve();
    expect(store.getSnapshot()[0]).toMatchObject({
      packetId: 501,
      sendState: 'sent',
      delivered: { to: 1, of: 1 },
    });
  });

  it('never sends a shape to a group, or one the shared rule refuses', () => {
    const { radio, client, store } = setup();
    expect(() => sendShape(radio, store, party, ROUTE)).toThrow(ChatSendError);
    const tooMany = {
      ...ROUTE,
      points: Array.from({ length: SHARED_SHAPE_LIMITS.maxPoints + 1 }, (_, i) => ({
        lat: 46.35 + i * 1e-4,
        lon: -94.2,
      })),
    };
    expect(() => sendShape(radio, store, directConversation(DALE), tooMany)).toThrow(
      SHAPE_PROBLEMS.tooManyPoints,
    );
    expect(client.sentApp).toEqual([]);
    expect(store.getSnapshot()).toEqual([]);
  });
});

describe('shapes in direct messages', () => {
  it('shows a shape sent to us in its direct thread, once, and drops anything else', () => {
    const { client, store } = setup();
    const message = {
      type: AppMessageType.SharedShape as const,
      id: 9,
      sender: DALE,
      time: NOW / 1000,
      ...ROUTE,
    };
    const hear = (m: AppMessage, to = ME) =>
      client.fire('appMessage', { ...meta, to, from: m.sender, message: m });
    hear(message);
    hear(message); // a relayed copy of the same (sender, message id)
    hear({ ...message, id: 10 }, 0xffffffff); // broadcast: not a direct message
    hear({ ...message, id: 11, shape: SharedShapeKind.Area, points: ROUTE.points.slice(0, 2) });
    expect(store.getSnapshot()).toEqual([
      {
        kind: 'shape',
        id: `app:${DALE}:9`,
        messageId: 9,
        conversation: directConversation(DALE),
        from: DALE,
        fromName: 'Dale',
        mine: false,
        at: NOW,
        shape: ROUTE,
      },
    ]);
    expect(conversationItems(store.getSnapshot(), party)).toEqual([]);
  });

  it('sums a shape up in one line', () => {
    expect(shapeSummary({ shape: SharedShapeKind.Pin, points: ROUTE.points.slice(0, 1) })).toBe(
      'Pin',
    );
    expect(shapeSummary(ROUTE)).toBe('Line, 3 points, 0.2 mi');
    expect(shapeSummary({ ...ROUTE, shape: SharedShapeKind.Area })).toMatch(
      /^Area, 3 corners, \d+ acres?$/,
    );
  });
});

describe('shapes in direct messages', () => {
  it('fits a shape into its preview, a pin in the middle', () => {
    const box = { width: 200, height: 100, pad: 10 };
    const at = previewPoints(ROUTE.points, box);
    for (const p of at) {
      expect(p.x).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(p.x).toBeLessThanOrEqual(190 + 1e-9);
      expect(p.y).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(p.y).toBeLessThanOrEqual(90 + 1e-9);
    }
    // North is up: the last point is the furthest north, so the highest.
    expect(at[2]!.y).toBeLessThan(at[0]!.y);
    expect(previewPoints(ROUTE.points.slice(0, 1), box)).toEqual([{ x: 100, y: 50 }]);
  });

  it('keeps the map overlay in memory until Hide', () => {
    const overlay = createShapeOverlayStore();
    const seen: unknown[] = [];
    overlay.subscribe(() => seen.push(overlay.get()));
    const shown = { conversation: directConversation(DALE), name: 'Dale', focus: 'app:1:2' };
    overlay.show(shown);
    overlay.hide();
    expect(seen).toEqual([shown, null]);
  });
});
