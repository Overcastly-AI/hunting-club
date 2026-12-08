import type { CheckInBoard, DeliveryTracker } from '@huntclub/core';
import {
  AppMessageType,
  LOCATION_SHARE_CODES,
  MAX_TEXT_CHARS,
  randomUint32,
  sharedShapeProblem,
  type AppMessage,
  type DeliveryResult,
  type MeshClient,
  type RandomSource,
  type SendHandle,
  type SendOptions,
  type SendProblem,
  type SharedShapeData,
  type Unsubscribe,
} from '@huntclub/mesh';
import { createContext } from 'react';

import type { Audience } from '../domain/audience';
import { memberIdentity, type MapNames, type MapNode } from '../map/meshMapData';
import { placeOf, zoneOnlyWords } from '../map/place';
import { randomBytes } from '../radio/random';
import {
  chatItemId,
  directConversation,
  directPeer,
  groupConversation,
  type ChatItem,
  type ChatStore,
  type ConversationKey,
  type ShapeItem,
  type TrackedItem,
  type TrackedPatch,
} from './model';
import { SHAPE_PROBLEMS } from './shapes';
import { deliveryFailed, systemCardText } from './wording';

/**
 * What Chat needs from the radio. RadioProvider (Milestone 2) provides it with
 * `<ChatRadioContext.Provider>`; until then it is null and Chat says to connect a radio.
 */
export type ChatRadio = {
  client: Pick<
    MeshClient,
    'on' | 'sendText' | 'sendAppMessage' | 'myNodeNum' | 'hasPublicKey' | 'requestNodeInfo'
  > & {
    nodes: ReadonlyMap<number, MapNode>;
  };
  delivery: Pick<DeliveryTracker, 'track' | 'on'>;
  board: Pick<CheckInBoard, 'get'>;
  audience: Audience;
  names?: MapNames;
  /** How many others should get a group message (party or club size minus us), for "Delivered to N of M". */
  groupSize: (segment: 'club' | 'party') => number;
  /** Radio channel index for a group segment, and the segment a received channel belongs to. */
  channelOf: (segment: 'club' | 'party') => number;
  segmentOfChannel: (channel: number) => 'club' | 'party';
  /** Message ids for shared shapes; the phone's secure random bytes unless given. */
  random?: RandomSource;
};

export const ChatRadioContext = createContext<ChatRadio | null>(null);

export const nameOf = (radio: ChatRadio, node: number) =>
  memberIdentity(radio.client.nodes.get(node), node, radio.names ?? {}).displayName;

const placeNow = (radio: ChatRadio, node: number) => {
  const checkIn = radio.board.get(node);
  return checkIn ? placeOf(checkIn, radio.names ?? {}) : undefined;
};

/**
 * A check-in, check-out, Ask for a Hand or harvest card, in the thread of the channel it came on:
 * Whole club for the club's channel, Hunting Party for a party's.
 */
function systemItem(
  radio: ChatRadio,
  message: AppMessage,
  channel: number,
  at: number,
): ChatItem | undefined {
  const event =
    message.type === AppMessageType.CheckIn
      ? 'checkIn'
      : message.type === AppMessageType.CheckOut
        ? 'checkOut'
        : message.type === AppMessageType.HelpRequest
          ? 'help'
          : message.type === AppMessageType.HarvestShare
            ? 'harvest'
            : undefined;
  if (!event) return undefined;
  const name = nameOf(radio, message.sender);
  const names = radio.names ?? {};
  // A check-in or harvest from a hunter sharing zone only: their zone in words, never a spot.
  const zoneOnly =
    (message.type === AppMessageType.CheckIn || message.type === AppMessageType.HarvestShare) &&
    message.share === LOCATION_SHARE_CODES.zone;
  const zone = zoneOnly ? zoneOnlyWords(message, names) : undefined;
  const place =
    message.type === AppMessageType.CheckIn && !zoneOnly ? placeOf(message, names) : undefined;
  const species = message.type === AppMessageType.HarvestShare ? message.species : undefined;
  return {
    kind: 'system',
    id: chatItemId('system', message.sender, message.id),
    messageId: message.id,
    conversation: groupConversation(radio.segmentOfChannel(channel)),
    event,
    from: message.sender,
    fromName: name,
    at,
    text: systemCardText(event, name, {
      ...(place ? { place } : {}),
      ...(zone ? { zone } : {}),
      ...(species ? { species } : {}),
    }),
    ...(zoneOnly ? { zoneOnly } : {}),
  };
}

/**
 * A direct message our radio would not send because it had not heard the other radio's node info
 * yet: sent again by itself once it has (connectChat).
 */
const waitsForPeer = (item: ChatItem, node: number): item is TrackedItem =>
  item.kind !== 'system' &&
  item.mine &&
  item.sendState === 'failed' &&
  item.problem === 'peer-unknown' &&
  directPeer(item.conversation) === node;

/**
 * Feeds the chat store from the radio: texts, system cards and delivery receipts. A direct
 * message that failed because our radio did not know the other radio yet is sent again, once,
 * when its node info arrives.
 */
export function connectChat(
  radio: ChatRadio,
  store: ChatStore,
  now: () => number = Date.now,
): Unsubscribe {
  const resent = new Set<string>();
  const offs = [
    radio.client.on('text', (event) => {
      if (event.from === radio.client.myNodeNum) return;
      const conversation: ConversationKey = event.isDirect
        ? directConversation(event.from)
        : groupConversation(radio.segmentOfChannel(event.channel));
      const place = placeNow(radio, event.from);
      store.add({
        kind: 'text',
        id: chatItemId('text', event.from, event.packetId),
        messageId: event.packetId,
        conversation,
        from: event.from,
        fromName: nameOf(radio, event.from),
        mine: false,
        text: event.text,
        at: event.rxTime ? event.rxTime * 1000 : now(),
        ...(place ? { place } : {}),
      });
    }),
    radio.client.on('appMessage', ({ message, to, channel }) => {
      if (message.sender === radio.client.myNodeNum) return;
      const at = message.time ? message.time * 1000 : now();
      if (message.type === AppMessageType.SharedShape) {
        // Only a shape sent to us, in its direct conversation, and only one the shared rule
        // accepts. A shape never reaches a group conversation or the club's map.
        if (to !== radio.client.myNodeNum) return;
        const { shape, points, label } = message;
        const data: SharedShapeData = { shape, points, ...(label ? { label } : {}) };
        if (sharedShapeProblem(data)) return;
        store.add({
          kind: 'shape',
          id: chatItemId('shape', message.sender, message.id),
          messageId: message.id,
          conversation: directConversation(message.sender),
          from: message.sender,
          fromName: nameOf(radio, message.sender),
          mine: false,
          at,
          shape: data,
        });
        return;
      }
      const item = systemItem(radio, message, channel, at);
      if (item) store.add(item);
    }),
    radio.delivery.on('delivery', (d) =>
      store.updateMine('messageId', d.id, {
        delivered: { to: d.deliveredTo.length, of: d.expected },
      }),
    ),
    radio.client.on('nodeinfo', ({ node }) => {
      if (!radio.client.hasPublicKey(node.num)) return;
      for (const item of store.getSnapshot()) {
        if (!waitsForPeer(item, node.num) || resent.has(item.id)) continue;
        resent.add(item.id);
        retryChat(radio, store, item);
      }
    }),
  ];
  return () => offs.forEach((off) => off());
}

export class ChatSendError extends Error {}

/**
 * How a conversation goes out: a group to its channel; a direct message to the one node, with an
 * ack (the other radio's own ack is the delivery), and how many should get it.
 */
function routeOf(
  radio: ChatRadio,
  conversation: ConversationKey,
): { opts: SendOptions; expected: number; peer?: number } {
  const peer = directPeer(conversation);
  if (peer !== undefined) return { opts: { to: peer, wantAck: true }, expected: 1, peer };
  const segment = conversation.slice('group:'.length) as 'club' | 'party';
  return { opts: { channel: radio.channelOf(segment) }, expected: radio.groupSize(segment) };
}

/** Sends a text to a conversation and tracks it; returns the item added. */
export function sendChat(
  radio: ChatRadio,
  store: ChatStore,
  conversation: ConversationKey,
  text: string,
  now: () => number = Date.now,
): ChatItem {
  const body = text.trim();
  if (!body) throw new ChatSendError('Type a message first');
  if ([...body].length > MAX_TEXT_CHARS)
    throw new ChatSendError(`Keep it to ${MAX_TEXT_CHARS} characters`);
  const route = routeOf(radio, conversation);
  const handle = radio.client.sendText(body, route.opts);
  radio.delivery.track(handle.id, route.expected);
  const me = radio.client.myNodeNum;
  const item: ChatItem = {
    kind: 'text',
    id: chatItemId('text', me, handle.id),
    messageId: handle.id,
    conversation,
    from: me,
    fromName: 'You',
    mine: true,
    text: body,
    at: now(),
    sendState: 'sending',
    packetId: handle.id,
    delivered: { to: 0, of: route.expected },
  };
  store.add(item);
  trackSend(radio, store, handle, route.peer);
  return item;
}

/** What failed, from the radio's result for the packet (undefined: it went out). */
export function resultProblem(result: DeliveryResult): SendProblem | 'cancelled' | undefined {
  switch (result.status) {
    case 'failed':
      return result.problem;
    case 'timeout':
      return 'no-answer';
    case 'cancelled':
      return 'cancelled';
    default:
      return undefined;
  }
}

/**
 * Our message's state from the radio's result for the packet it went out in. A direct message
 * the other radio acked is delivered. When our radio did not know the other radio yet, it is
 * asked for its node info (connectChat sends the message again once it arrives).
 */
function trackSend(radio: ChatRadio, store: ChatStore, handle: SendHandle, peer?: number) {
  void handle.result.then((result) => {
    const problem = resultProblem(result);
    let patch: TrackedPatch;
    if (problem === undefined) {
      const deliveredByPeer = peer !== undefined && result.status === 'acked' && result.by === peer;
      patch = { sendState: 'sent', ...(deliveredByPeer ? { delivered: { to: 1, of: 1 } } : {}) };
    } else {
      patch = {
        sendState: 'failed',
        ...(problem !== 'cancelled' ? { problem } : {}),
      };
      if (problem === 'peer-unknown' && peer !== undefined) radio.client.requestNodeInfo(peer);
    }
    store.updateMine('packetId', handle.id, patch);
  });
}

/** The SharedShape app message for one of our shapes (sent first, and again on a retry). */
function shapeMessage(me: number, id: number, at: number, shape: SharedShapeData): AppMessage {
  return {
    type: AppMessageType.SharedShape,
    id,
    sender: me,
    time: Math.floor(at / 1000),
    shape: shape.shape,
    points: shape.points,
    ...(shape.label ? { label: shape.label } : {}),
  };
}

/**
 * Sends one of our failed messages again, to the same conversation, and tracks the new try, so
 * the other phone shows it once (it de-duplicates on sender and message id). A plain text has no
 * id of ours on the wire, only its Meshtastic packet id, so it goes out again under that same
 * packet id: still a stock TEXT_MESSAGE_APP (see SendOptions.id). A shape keeps its app message id
 * (and its packet id while this app run knows it).
 */
export function retryChat(radio: ChatRadio, store: ChatStore, item: TrackedItem): void {
  if (!deliveryFailed(item)) return;
  const route = routeOf(radio, item.conversation);
  const opts: SendOptions = {
    ...route.opts,
    ...(item.packetId !== undefined ? { id: item.packetId } : {}),
  };
  const handle =
    item.kind === 'text'
      ? radio.client.sendText(item.text, opts)
      : radio.client.sendAppMessage(
          shapeMessage(radio.client.myNodeNum, item.messageId, item.at, item.shape),
          opts,
        );
  // Receipts name the message id; tracking is kept if this app run already tracks it.
  radio.delivery.track(item.messageId, route.expected);
  store.updateMine('messageId', item.messageId, {
    sendState: 'sending',
    packetId: handle.id,
    problem: undefined,
  });
  trackSend(radio, store, handle, route.peer);
}

/**
 * Sends a pin, line or area to the one hunter of a direct conversation, as a direct text goes
 * (to their node, with an ack; the radio queues it), and tracks it; returns the item added.
 * Refuses what the shared rule refuses (it would not fit one packet, or is no shape).
 */
export function sendShape(
  radio: ChatRadio,
  store: ChatStore,
  conversation: ConversationKey,
  shape: SharedShapeData,
  now: () => number = Date.now,
): ShapeItem {
  const peer = directPeer(conversation);
  if (peer === undefined) throw new ChatSendError('Shapes go to one person, in a direct message');
  const problem = sharedShapeProblem(shape);
  if (problem) throw new ChatSendError(SHAPE_PROBLEMS[problem]);
  const me = radio.client.myNodeNum;
  const at = now();
  const id = randomUint32(radio.random ?? randomBytes);
  const route = routeOf(radio, conversation);
  const handle = radio.client.sendAppMessage(shapeMessage(me, id, at, shape), route.opts);
  // Receipts name the app message id; the radio's ack names the packet.
  radio.delivery.track(id, 1);
  const item: ShapeItem = {
    kind: 'shape',
    id: chatItemId('shape', me, id),
    messageId: id,
    conversation,
    from: me,
    fromName: 'You',
    mine: true,
    at,
    shape,
    sendState: 'sending',
    packetId: handle.id,
    delivered: { to: 0, of: 1 },
  };
  store.add(item);
  trackSend(radio, store, handle, peer);
  return item;
}
