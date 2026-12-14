// Shapes in direct messages: sent and received over the radio, checked and shown.
import {
  AppMessageType,
  SHARED_SHAPE_LIMITS,
  SharedShapeKind,
  type AppMessage,
} from '@huntclub/mesh';

import {
  CHAT_DALE as DALE,
  CHAT_ME as ME,
  connectedChat,
  CREEK_ROUTE as ROUTE,
  PACKET_META,
  PARTY_CHAT,
} from '../../test-utils/chatFixtures';
import { NOW } from '../../test-utils/mapFixtures';
import { ChatSendError, retryChat, sendShape } from '../ChatRadio';
import { createShapeOverlayStore } from '../shapeOverlay';
import { previewPoints, SHAPE_PROBLEMS, shapeSummary } from '../shapes';
import { conversationItems, directConversation, type ChatItem } from '../model';
import { deliveryText } from '../wording';

const MESSAGE_ID = 0x2a2a2a2a;

describe('shapes in direct messages', () => {
  it('sends a shape to the one hunter of the thread, like a direct text, and tracks it', async () => {
    const { radio, client, delivery, store } = connectedChat();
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
    const { radio, client, delivery, store } = connectedChat();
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
    const { radio, client, store } = connectedChat();
    expect(() => sendShape(radio, store, PARTY_CHAT, ROUTE)).toThrow(ChatSendError);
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
    const { client, store } = connectedChat();
    const message = {
      type: AppMessageType.SharedShape as const,
      id: 9,
      sender: DALE,
      time: NOW / 1000,
      ...ROUTE,
    };
    const hear = (m: AppMessage, to = ME) =>
      client.fire('appMessage', { ...PACKET_META, to, from: m.sender, message: m });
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
    expect(conversationItems(store.getSnapshot(), PARTY_CHAT)).toEqual([]);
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
