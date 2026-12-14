import type { DeliveryState, MemberCheckIn } from '@huntclub/core';
import {
  CheckInMode,
  Emitter,
  SharedShapeKind,
  type AppMessage,
  type DeliveryResult,
  type MeshClientEvents,
  type SendOptions,
  type SharedShapeData,
} from '@huntclub/mesh';

import type { ChatRadio } from '../chat/ChatRadio';
import { connectChat } from '../chat/chatReceive';
import {
  chatItemId,
  createChatStore,
  directConversation,
  groupConversation,
  type ConversationKey,
  type ShapeItem,
  type TextItem,
} from '../chat/model';
import type { MapNode } from '../map/meshMapData';
import { NOW } from './mapFixtures';

/** Our node, and Dale's: the one other hunter the chat fixtures know. */
export const CHAT_ME = 0x1000;
export const CHAT_DALE = 0x2000;

/** The chat's radio client: what it sent, results to hand back, and events to fire. */
export class FakeChatClient extends Emitter<MeshClientEvents> {
  myNodeNum = CHAT_ME;
  nodes = new Map<number, MapNode>([[CHAT_DALE, { num: CHAT_DALE, user: { longName: 'Dale' } }]]);
  sent: { text: string; opts: SendOptions | undefined }[] = [];
  sentApp: { message: AppMessage; opts: SendOptions | undefined }[] = [];
  results: DeliveryResult[] = [{ status: 'sent' }];
  /** Nodes whose public key our radio holds (it can send them a direct message). */
  keys = new Set<number>([CHAT_DALE]);
  /** Nodes asked for their node info, in order. */
  nodeInfoRequests: number[] = [];
  hasPublicKey = (node: number) => this.keys.has(node);
  requestNodeInfo = (node: number) => {
    this.nodeInfoRequests.push(node);
    return undefined;
  };
  sendText = (body: string, opts?: SendOptions) => {
    this.sent.push({ text: body, opts });
    return {
      id: opts?.id ?? 100 + this.sent.length,
      result: Promise.resolve<DeliveryResult>(this.results.shift() ?? { status: 'sent' }),
    };
  };
  sendAppMessage = (message: AppMessage, opts?: SendOptions) => {
    this.sentApp.push({ message, opts });
    return {
      id: opts?.id ?? 500 + this.sentApp.length,
      result: Promise.resolve<DeliveryResult>(this.results.shift() ?? { status: 'sent' }),
    };
  };
  fire<K extends keyof MeshClientEvents>(event: K, payload: MeshClientEvents[K]) {
    this.emit(event, payload);
  }
}

/** Counts what the chat tracks, and fires receipts. */
export class FakeDeliveryTracker extends Emitter<{ delivery: DeliveryState }> {
  tracked: [number, number][] = [];
  track = (id: number, expected: number) => void this.tracked.push([id, expected]);
  fire(d: DeliveryState) {
    this.emit('delivery', d);
  }
}

/**
 * A party chat radio over the fakes: Dale, checked in where `checkIn` says (the board), and
 * message ids from a fixed byte (0x2a2a2a2a).
 */
export function fakeChatRadio(
  opts: { checkIn?: Pick<MemberCheckIn, 'node' | 'mode' | 'standId'> } = {},
) {
  const checkIn: MemberCheckIn | undefined = opts.checkIn && {
    checkInId: 1,
    since: NOW,
    ...opts.checkIn,
  };
  return {
    client: new FakeChatClient(),
    delivery: new FakeDeliveryTracker(),
    board: { get: (n: number) => (n === checkIn?.node ? checkIn : undefined) },
    audience: 'party',
    names: { stand: () => 'Creek Stand' },
    groupSize: () => 2,
    channelOf: () => 0,
    segmentOfChannel: () => 'party' as const,
    random: (n: number) => new Uint8Array(n).fill(0x2a),
  } satisfies ChatRadio;
}

/** A drag route by the creek, as a hunter draws it. */
export const CREEK_ROUTE: SharedShapeData = {
  shape: SharedShapeKind.Line,
  label: 'Drag out this way',
  points: [
    { lat: 46.35812, lon: -94.20031 },
    { lat: 46.35907, lon: -94.19876 },
    { lat: 46.36044, lon: -94.19802 },
  ],
};

/** Dale's drag route as it arrives in his direct thread: a shape bubble, and the map's overlay. */
export const DALE_ROUTE_ITEM: ShapeItem = {
  kind: 'shape',
  id: chatItemId('shape', CHAT_DALE, 3),
  from: CHAT_DALE,
  messageId: 3,
  conversation: directConversation(CHAT_DALE),
  fromName: 'Dale',
  mine: false,
  shape: CREEK_ROUTE,
  at: NOW,
};

/** Someone else's text as it lands in a conversation: Dale's unless `from` says, sent at `at`. */
export function incomingText(
  conversation: ConversationKey,
  messageId: number,
  at: number,
  from = CHAT_DALE,
): TextItem {
  return {
    kind: 'text',
    id: chatItemId('text', from, messageId),
    from,
    messageId,
    conversation,
    fromName: 'Dale',
    mine: false,
    text: 'Seeing deer',
    at,
  };
}

/** The party's chat. */
export const PARTY_CHAT = groupConversation('party');

/** Dale's text in the party's chat, but for `over`. */
export const chatText = (over: Partial<TextItem> = {}): TextItem => ({
  kind: 'text',
  id: 't1',
  messageId: 1,
  conversation: PARTY_CHAT,
  from: CHAT_DALE,
  fromName: 'Dale',
  mine: false,
  text: 'Seeing deer',
  at: NOW,
  ...over,
});

/** A received packet's metadata, as the radio client hands it with a message. */
export const PACKET_META = { packetId: 7, to: 0, channel: 0, rxTime: 0, rxSnr: 0 };

/** A chat store connected to a fake radio that hears Dale checked in at stand 7. */
export function connectedChat() {
  const radio = fakeChatRadio({
    checkIn: { node: CHAT_DALE, mode: CheckInMode.Stand, standId: 7 },
  });
  const store = createChatStore();
  const stop = connectChat(radio, store, () => NOW);
  return { radio, client: radio.client, delivery: radio.delivery, store, stop };
}
