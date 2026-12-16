// Direct messages end to end: two phones with the app's whole radio stack over one simulated mesh
// whose radios behave like stock firmware 2.5+ (public-key direct messages, FakeTransport), and
// the bubble's delivery line with Try again.
import { Protobufs } from '@huntclub/mesh';
import { FakeAir, FakeRadio } from '@huntclub/mesh/testing';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { RADIO_A, RADIO_B } from '../../test-utils/radioFixtures';
import { phone, wait } from '../../test-utils/radioPhones';
import { inTheme } from '../../test-utils/themeAudit';
import { retryChat, sendChat } from '../ChatRadio';
import { MessageBubble } from '../components';
import { conversationItems, directConversation, type ChatItem } from '../model';
import { SEND_PROBLEM_TEXT, deliveryText } from '../wording';

const { Portnums } = Protobufs;
const A = RADIO_A.nodeNum;
const B = RADIO_B.nodeNum;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

/** Jake's phone and Sam's, in a free party; `before` runs once their radios have met. */
async function twoPhones(before: (a: FakeRadio, b: FakeRadio) => void = () => undefined) {
  const air = new FakeAir();
  const radioA = new FakeRadio(RADIO_A);
  const radioB = new FakeRadio(RADIO_B);
  air.attach(radioA, radioB);
  before(radioA, radioB);
  const jake = await phone(air, RADIO_A, 1, { club: null, radio: radioA });
  const sam = await phone(air, RADIO_B, 2, { club: null, radio: radioB });
  await wait(1_000);
  return { air, radioA, jake, sam };
}

const mineIn = (items: readonly ChatItem[]) => {
  const item = items.find((i) => i.kind === 'text' && i.mine);
  return item?.kind === 'text' ? item : undefined;
};

describe('direct messages between two phones', () => {
  it('reach the other hunter’s direct thread, and show Delivered on the other radio’s ack', async () => {
    const { jake, sam } = await twoPhones();
    await act(async () => {
      sendChat(jake.contexts.chat!, jake.chat, directConversation(B), 'Meet at the truck');
    });
    await wait(3_000);

    expect(conversationItems(sam.chat.getSnapshot(), directConversation(A))).toEqual([
      expect.objectContaining({ kind: 'text', text: 'Meet at the truck', mine: false, from: A }),
    ]);
    expect(sam.chat.getSnapshot().filter((i) => i.conversation.startsWith('group:'))).toEqual([]);
    expect(deliveryText(mineIn(jake.chat.getSnapshot())!)).toBe('Delivered');
  });

  it('when Jake’s radio has not met Sam’s yet: it asks, and sends once it knows it', async () => {
    const { air, radioA, jake, sam } = await twoPhones((a) => a.knownNodes.delete(B));
    await act(async () => {
      sendChat(jake.contexts.chat!, jake.chat, directConversation(B), 'Meet at the truck');
    });
    await wait(5_000);
    // Jake's radio refused the first try; a node-info request went to Sam's radio, Sam's answered,
    // and the text went again by itself.
    const texts = radioA
      .sentPackets()
      .filter((p) => p.to === B && p.payloadVariant.case === 'decoded')
      .map((p) => (p.payloadVariant.value as { portnum: number }).portnum);
    expect(texts).toEqual([
      Portnums.PortNum.TEXT_MESSAGE_APP,
      Portnums.PortNum.NODEINFO_APP,
      Portnums.PortNum.TEXT_MESSAGE_APP,
    ]);
    expect(air.log.some((p) => p.from === B && p.to === A && p.data.requestId)).toBe(true);

    expect(deliveryText(mineIn(jake.chat.getSnapshot())!)).toBe('Delivered');
    expect(conversationItems(sam.chat.getSnapshot(), directConversation(A))).toHaveLength(1);
  });
});

describe('direct messages between two phones', () => {
  it('when Sam’s radio is on another group: Sam gets it, and his receipt comes back to Jake alone', async () => {
    // Same channel name (so the same frequency slot) with another key: Sam's radio hears Jake's
    // radio and reads only its public-key direct message. Sam's receipt goes back the same way (a
    // direct message to Jake), not on Sam's own channel, which Jake's radio cannot read.
    const { jake, sam } = await twoPhones((_, b) => {
      b.channels[0]!.settings!.psk = new Uint8Array(32).fill(9);
    });
    await act(async () => {
      sendChat(jake.contexts.chat!, jake.chat, directConversation(B), 'Meet at the truck');
    });
    await wait(5_000);
    expect(conversationItems(sam.chat.getSnapshot(), directConversation(A))).toHaveLength(1);
    expect(deliveryText(mineIn(jake.chat.getSnapshot())!)).toBe('Delivered');
  });
});

describe('Try again after a lost ack', () => {
  it('Sam’s phone shows the text once, and Jake’s says Delivered', async () => {
    // Sam's radio is on another group: it gets the text, but its ack (and Sam's receipt) cannot
    // come back.
    let samRadio!: FakeRadio;
    const { radioA, jake, sam } = await twoPhones((_, b) => {
      samRadio = b;
      b.channels[0]!.settings!.name = 'Another party';
    });
    await act(async () => {
      sendChat(jake.contexts.chat!, jake.chat, directConversation(B), 'Meet at the truck');
    });
    await wait(5_000);
    expect(deliveryText(mineIn(jake.chat.getSnapshot())!)).toBe(
      SEND_PROBLEM_TEXT['no-answer'].direct,
    );

    // Back on the party's group, Jake tries again.
    samRadio.channels[0]!.settings!.name = radioA.channels[0]!.settings!.name;
    await act(async () => {
      retryChat(jake.contexts.chat!, jake.chat, mineIn(jake.chat.getSnapshot())!);
    });
    await wait(5_000);
    const texts = radioA.sentPackets().filter((p) => p.to === B);
    expect(texts).toHaveLength(2);
    expect(texts[1]!.id).toBe(texts[0]!.id);
    expect(conversationItems(sam.chat.getSnapshot(), directConversation(A))).toEqual([
      expect.objectContaining({ kind: 'text', text: 'Meet at the truck', from: A }),
    ]);
    expect(deliveryText(mineIn(jake.chat.getSnapshot())!)).toBe('Delivered');
  });
});

describe('the delivery line', () => {
  const failed: Extract<ChatItem, { kind: 'text' }> = {
    kind: 'text',
    id: 'text:1:7',
    messageId: 7,
    packetId: 7,
    conversation: directConversation(B),
    from: A,
    fromName: 'You',
    mine: true,
    text: 'Meet at the truck',
    at: Date.UTC(2026, 11, 5, 15),
    sendState: 'failed',
    problem: 'unreadable',
    delivered: { to: 0, of: 1 },
  };

  it('says why it failed and offers Try again', async () => {
    jest.useRealTimers();
    const onRetry = jest.fn();
    await render(await inTheme(<MessageBubble item={failed} onRetry={onRetry} />, 'dark'));
    expect(screen.getByText(SEND_PROBLEM_TEXT.unreadable.direct)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Try sending it again'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('offers no Try again once delivered', async () => {
    jest.useRealTimers();
    const delivered = { ...failed, sendState: 'sent', delivered: { to: 1, of: 1 } } as const;
    const { problem: _problem, ...item } = delivered;
    await render(await inTheme(<MessageBubble item={item} onRetry={jest.fn()} />, 'dark'));
    expect(screen.getByText('Delivered')).toBeTruthy();
    expect(screen.queryByLabelText('Try sending it again')).toBeNull();
  });
});
