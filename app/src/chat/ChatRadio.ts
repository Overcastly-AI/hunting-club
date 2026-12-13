import type { CheckInBoard, DeliveryTracker } from '@huntclub/core';
import {
  AppMessageType,
  randomUint32,
  sharedShapeProblem,
  textRoom,
  type AppMessage,
  type DeliveryResult,
  type MeshClient,
  type RandomSource,
  type SendHandle,
  type SendOptions,
  type SendProblem,
  type SharedShapeData,
} from '@huntclub/mesh';
import { createContext } from 'react';

import type { Audience } from '../domain/audience';
import { memberIdentity, type MapNames, type MapNode } from '../map/meshMapData';
import { randomBytes } from '../radio/random';
import {
  chatItemId,
  directPeer,
  type ChatItem,
  type ChatStore,
  type ConversationKey,
  type ShapeItem,
  type TrackedItem,
  type TrackedPatch,
} from './model';
import { SHAPE_PROBLEMS } from './shapes';
import { TOO_LONG_FOR_RADIO, deliveryFailed } from './wording';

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
  const route = routeOf(radio, conversation);
  if (textRoom(body, route.peer !== undefined).over) throw new ChatSendError(TOO_LONG_FOR_RADIO);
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
