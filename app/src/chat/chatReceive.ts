// Chat from the radio (ChatRadio.ts sends): texts, shapes and system cards other radios send
// us, and delivery receipts, into the chat store.
import {
  AppMessageType,
  LOCATION_SHARE_CODES,
  sharedShapeProblem,
  type AppMessage,
  type AppMessageEvent,
  type SharedShape,
  type SharedShapeData,
  type TextEvent,
  type Unsubscribe,
} from '@huntclub/mesh';

import { placeOf, zoneOnlyWords } from '../map/place';
import { nameOf, retryChat, type ChatRadio } from './ChatRadio';
import {
  chatItemId,
  directConversation,
  directPeer,
  groupConversation,
  type ChatItem,
  type ChatStore,
  type ConversationKey,
  type TrackedItem,
} from './model';
import { systemCardText } from './wording';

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

/** A text another radio sent us, in its conversation, with where its sender is checked in. */
function textItem(radio: ChatRadio, event: TextEvent, now: () => number): ChatItem {
  const conversation: ConversationKey = event.isDirect
    ? directConversation(event.from)
    : groupConversation(radio.segmentOfChannel(event.channel));
  const place = placeNow(radio, event.from);
  return {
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
  };
}

/**
 * A shape another hunter sent us. Only a shape sent to us, in its direct conversation, and only
 * one the shared rule accepts. A shape never reaches a group conversation or the club's map.
 */
function shapeItem(
  radio: ChatRadio,
  message: SharedShape,
  to: number,
  at: number,
): ChatItem | undefined {
  if (to !== radio.client.myNodeNum) return undefined;
  const { shape, points, label } = message;
  const data: SharedShapeData = { shape, points, ...(label ? { label } : {}) };
  if (sharedShapeProblem(data)) return undefined;
  return {
    kind: 'shape',
    id: chatItemId('shape', message.sender, message.id),
    messageId: message.id,
    conversation: directConversation(message.sender),
    from: message.sender,
    fromName: nameOf(radio, message.sender),
    mine: false,
    at,
    shape: data,
  };
}

/** The chat item an app message from another radio makes: a shape or a system card, or none. */
function appMessageItem(
  radio: ChatRadio,
  { message, to, channel }: AppMessageEvent,
  now: () => number,
): ChatItem | undefined {
  const at = message.time ? message.time * 1000 : now();
  return message.type === AppMessageType.SharedShape
    ? shapeItem(radio, message, to, at)
    : systemItem(radio, message, channel, at);
}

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
      if (event.from !== radio.client.myNodeNum) store.add(textItem(radio, event, now));
    }),
    radio.client.on('appMessage', (event) => {
      if (event.message.sender === radio.client.myNodeNum) return;
      const item = appMessageItem(radio, event, now);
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
