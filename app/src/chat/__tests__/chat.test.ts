import type { CheckInBoard, DeliveryTracker } from '@huntclub/core';
import { TEXT_MAX_BYTES, type MeshClient } from '@huntclub/mesh';

import { CHAT_DALE as DALE, chatText, PARTY_CHAT } from '../../test-utils/chatFixtures';
import { NOW } from '../../test-utils/mapFixtures';
import { type ChatRadio } from '../ChatRadio';
import {
  CHAT_HISTORY_LIMIT,
  chatSegments,
  conversationItems,
  createChatStore,
  directConversation,
  directPeers,
} from '../model';
import {
  NOT_SENT,
  SEND_PROBLEM_TEXT,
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

describe('chat model', () => {
  it('offers Party and Direct free, and Whole Club for clubs', () => {
    expect(chatSegments(false)).toEqual(['party', 'direct']);
    expect(chatSegments(true)).toEqual(['club', 'direct']);
    // A club shows Party only while a party exists inside it (its channel is on the radio).
    expect(chatSegments(true, true)).toEqual(['club', 'party', 'direct']);
  });

  it('drops duplicates, keeps conversations apart and caps history', () => {
    const store = createChatStore();
    store.add(chatText({ id: 'a' }));
    store.add(chatText({ id: 'a' }));
    store.add(chatText({ id: 'd', conversation: directConversation(DALE), at: NOW + 5 }));
    expect(conversationItems(store.getSnapshot(), PARTY_CHAT).map((i) => i.id)).toEqual(['a']);
    expect(directPeers(store.getSnapshot())).toEqual([{ node: DALE, lastAt: NOW + 5 }]);

    for (let i = 0; i < CHAT_HISTORY_LIMIT + 5; i++)
      store.add(chatText({ id: `m${i}`, at: NOW + i }));
    const kept = conversationItems(store.getSnapshot(), PARTY_CHAT);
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
    expect(deliveryText(chatText())).toBeUndefined();
    expect(
      deliveryText(chatText({ mine: true, sendState: 'sending', delivered: { to: 0, of: 0 } })),
    ).toBe('Sending…');
    expect(
      deliveryText(chatText({ mine: true, sendState: 'sent', delivered: { to: 2, of: 3 } })),
    ).toBe('Delivered to 2 of 3');
    expect(deliveryText(chatText({ mine: true, sendState: 'failed' }))).toBe(
      'Not sent. Check your radio.',
    );
  });
});

describe('chat wording', () => {
  it('shows "Sending…" until the radio has sent a group message, then who has it', () => {
    const mine = { mine: true, delivered: { to: 0, of: 2 } } as const;
    expect(deliveryText(chatText({ ...mine, sendState: 'sending' }))).toBe('Sending…');
    expect(deliveryText(chatText({ ...mine, sendState: 'sent' }))).toBe('Delivered to 0 of 2');
  });

  it('never says more got it than should have: a radio first heard by its receipt counts', () => {
    const mine = { mine: true, sendState: 'sent' } as const;
    expect(deliveryText(chatText({ ...mine, delivered: { to: 3, of: 2 } }))).toBe(
      'Delivered to 3 of 3',
    );
    // Nobody heard on the channel when it went out, then one receipt.
    expect(deliveryText(chatText({ ...mine, delivered: { to: 0, of: 0 } }))).toBe('Sent');
    expect(deliveryText(chatText({ ...mine, delivered: { to: 1, of: 0 } }))).toBe(
      'Delivered to 1 of 1',
    );
  });

  it('shows a direct message as sending, sent, then delivered once the other radio has it', () => {
    const dm = { mine: true, conversation: directConversation(DALE) } as const;
    const none = { to: 0, of: 1 };
    expect(deliveryText(chatText({ ...dm, sendState: 'sending', delivered: none }))).toBe(
      'Sending…',
    );
    expect(deliveryText(chatText({ ...dm, sendState: 'sent', delivered: none }))).toBe('Sent');
    expect(deliveryText(chatText({ ...dm, sendState: 'sent', delivered: { to: 1, of: 1 } }))).toBe(
      'Delivered',
    );
  });
});

describe('chat wording', () => {
  it('says why a message failed, in plain words, without channel or key jargon', () => {
    const dm = { mine: true, sendState: 'failed', conversation: directConversation(DALE) } as const;
    expect(deliveryText(chatText({ ...dm, problem: 'peer-unknown' }))).toBe(
      'Not delivered yet. Your radio is still getting to know theirs and will send it then.',
    );
    expect(deliveryText(chatText({ ...dm, problem: 'no-answer' }))).toBe(
      'Not delivered. No answer from their radio. They may be out of range.',
    );
    expect(deliveryText(chatText({ ...dm }))).toBe(NOT_SENT);
    // A receipt proves it arrived even when the radio's own ack was lost.
    expect(
      deliveryText(chatText({ ...dm, problem: 'no-answer', delivered: { to: 1, of: 1 } })),
    ).toBe('Delivered');
    expect(
      deliveryText(chatText({ mine: true, sendState: 'failed', delivered: { to: 1, of: 2 } })),
    ).toBe('Delivered to 1 of 2');
    expect(deliveryText(chatText({ mine: true, sendState: 'failed', problem: 'busy' }))).toBe(
      'Not sent. Your radio is busy. Try again in a moment.',
    );
    for (const words of Object.values(SEND_PROBLEM_TEXT).flatMap((t) => [t.direct, t.group])) {
      expect(words).not.toMatch(/channel|key|PKI|encrypt|node/i);
    }
  });

  it('reads a bubble with sender, place, time and text', () => {
    expect(
      bubbleLabel(chatText({ place: { kind: 'stand', name: 'Creek Stand' } }), '6:52 AM'),
    ).toBe('Dale, Creek Stand, 6:52 AM: Seeing deer');
  });
});
