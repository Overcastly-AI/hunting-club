// Chat over the radio: connectChat puts what is heard in its conversation; sendChat sends,
// tracks receipts and retries.
import {
  AppMessageType,
  CheckInMode,
  LOCATION_SHARE_CODES,
  TEXT_MAX_BYTES,
  type AppMessage,
} from '@huntclub/mesh';

import {
  CHAT_DALE as DALE,
  CHAT_ME as ME,
  chatText,
  connectedChat,
  PACKET_META,
  PARTY_CHAT,
} from '../../test-utils/chatFixtures';
import { NOW } from '../../test-utils/mapFixtures';
import { ChatSendError, retryChat, sendChat, type ChatRadio } from '../ChatRadio';
import { conversationItems, directConversation, type ChatItem } from '../model';
import { NOT_SENT, SEND_PROBLEM_TEXT, TOO_LONG_FOR_RADIO, deliveryText } from '../wording';

const PIN = { lat: 46.358, lon: -94.2 };

describe('connectChat', () => {
  it('puts party and direct texts in their conversations with the sender’s place', () => {
    const { client, store } = connectedChat();
    client.fire('text', { ...PACKET_META, from: DALE, text: 'Seeing deer', isDirect: false });
    client.fire('text', {
      ...PACKET_META,
      packetId: 8,
      from: DALE,
      text: 'Coming to you',
      isDirect: true,
    });
    client.fire('text', { ...PACKET_META, packetId: 9, from: ME, text: 'echo', isDirect: false });
    expect(conversationItems(store.getSnapshot(), PARTY_CHAT)).toEqual([
      chatText({
        id: `text:${DALE}:7`,
        messageId: 7,
        place: { kind: 'stand', name: 'Creek Stand' },
      }),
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
    const { radio, client, store } = connectedChat();
    (radio as ChatRadio).names = { stand: () => 'Creek Stand', zone: () => 'Creek Bottom' };
    const hear = (message: AppMessage) =>
      client.fire('appMessage', { ...PACKET_META, from: message.sender, message });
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
    const { client, store } = connectedChat();
    const hear = (message: AppMessage) =>
      client.fire('appMessage', { ...PACKET_META, from: message.sender, message });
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
    const { radio, client, delivery, store } = connectedChat();
    const item = sendChat(radio, store, PARTY_CHAT, '  All quiet  ', () => NOW);
    expect(client.sent).toEqual([{ text: 'All quiet', opts: { channel: 0 } }]);
    expect(delivery.tracked).toEqual([[101, 2]]);
    expect(item).toMatchObject({ mine: true, sendState: 'sending', delivered: { to: 0, of: 2 } });

    await Promise.resolve();
    delivery.fire({ id: 101, deliveredTo: [DALE], expected: 2 });
    const [sent] = store.getSnapshot();
    expect(sent && sent.kind === 'text' && deliveryText(sent)).toBe('Delivered to 1 of 2');
  });

  it('sends direct messages to one node and reports a failed send', async () => {
    const { radio, client, store } = connectedChat();
    client.results = [{ status: 'timeout' }];
    sendChat(radio, store, directConversation(DALE), 'Coming to you');
    expect(client.sent[0]?.opts).toEqual({ to: DALE, wantAck: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(store.getSnapshot()[0]).toMatchObject({ sendState: 'failed' });
  });

  it('shows a direct message delivered on the other radio’s own ack, without waiting for a receipt', async () => {
    const { radio, client, store } = connectedChat();
    client.results = [{ status: 'acked', by: DALE, implicit: false }];
    sendChat(radio, store, directConversation(DALE), 'Coming to you');
    await Promise.resolve();
    const [sent] = store.getSnapshot();
    expect(sent).toMatchObject({ sendState: 'sent', delivered: { to: 1, of: 1 } });
    expect(sent?.kind === 'text' && deliveryText(sent)).toBe('Delivered');
  });

  it('does not call a direct message delivered when only a relay was heard passing it on', async () => {
    const { radio, client, store } = connectedChat();
    client.results = [{ status: 'acked', by: ME, implicit: true }];
    sendChat(radio, store, directConversation(DALE), 'Coming to you');
    await Promise.resolve();
    const [sent] = store.getSnapshot();
    expect(sent?.kind === 'text' && deliveryText(sent)).toBe('Sent');
  });
});

describe('sendChat', () => {
  it('keeps the radio’s reason for a failed send, and a cancelled send is not sent', async () => {
    const { radio, client, store } = connectedChat();
    client.results = [
      { status: 'failed', code: 5, reason: 'MAX_RETRANSMIT', problem: 'no-answer' },
      { status: 'cancelled' },
    ];
    sendChat(radio, store, directConversation(DALE), 'one');
    sendChat(radio, store, PARTY_CHAT, 'two');
    await Promise.resolve();
    const [one, two] = store.getSnapshot();
    expect(one).toMatchObject({ sendState: 'failed', problem: 'no-answer' });
    expect(two).toMatchObject({ sendState: 'failed' });
    expect(two).not.toHaveProperty('problem');
    expect(two?.kind === 'text' && deliveryText(two)).toBe(NOT_SENT);
  });

  it('when our radio does not know theirs yet: asks for their node info, and sends again once it arrives', async () => {
    const { radio, client, store } = connectedChat();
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
    const { radio, client, delivery, store } = connectedChat();
    client.results = [
      { status: 'failed', code: 38, reason: 'RATE_LIMIT_EXCEEDED', problem: 'busy' },
      { status: 'sent' },
    ];
    const item = sendChat(radio, store, PARTY_CHAT, 'All quiet', () => NOW);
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
    const { radio, client, store } = connectedChat();
    const item = sendChat(radio, store, PARTY_CHAT, 'All quiet');
    retryChat(radio, store, item as Extract<ChatItem, { kind: 'text' }>);
    expect(client.sent).toHaveLength(1);
  });

  it('refuses empty and over-long messages', () => {
    const { radio, store } = connectedChat();
    expect(() => sendChat(radio, store, PARTY_CHAT, '   ')).toThrow(ChatSendError);
    expect(() => sendChat(radio, store, PARTY_CHAT, 'a'.repeat(TEXT_MAX_BYTES.group + 1))).toThrow(
      TOO_LONG_FOR_RADIO,
    );
    // Few characters, too many bytes: 60 emoji are 240 bytes, over what the radio takes.
    expect(() => sendChat(radio, store, PARTY_CHAT, '🦌'.repeat(60))).toThrow(TOO_LONG_FOR_RADIO);
    const dm = directConversation(DALE);
    expect(() => sendChat(radio, store, dm, 'a'.repeat(TEXT_MAX_BYTES.direct + 1))).toThrow(
      TOO_LONG_FOR_RADIO,
    );
    expect(sendChat(radio, store, dm, 'a'.repeat(TEXT_MAX_BYTES.direct))).toMatchObject({
      kind: 'text',
    });
  });
});
