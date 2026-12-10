import { joinMeta } from '@huntclub/design';
import { textRoom, type SendProblem } from '@huntclub/mesh';

import { placeLabel } from '../map/labels';
import type { HunterPlace } from '../map/types';
import { directPeer, type ChatItem, type TrackedItem } from './model';

/**
 * System card text for a check-in, check-out, help request or shared harvest. `zone` is where a
 * hunter sharing zone only is, in words ("Zone 3", "On the property"): it stands for the place.
 */
export function systemCardText(
  event: Extract<ChatItem, { kind: 'system' }>['event'],
  name: string,
  detail?: { place?: HunterPlace; zone?: string; species?: string },
): string {
  switch (event) {
    case 'checkIn':
      if (detail?.zone) return `${name} checked in: ${detail.zone}`;
      return detail?.place
        ? detail.place.kind === 'moving'
          ? `${name} checked in: ${placeLabel(detail.place)}`
          : `${name} checked in at ${placeLabel(detail.place)}`
        : `${name} checked in`;
    case 'checkOut':
      return `${name} checked out`;
    case 'help':
      return `${name} asked for a hand`;
    case 'harvest':
      return detail?.species
        ? `${name} shared a harvest: ${joinMeta([detail.species, detail.zone])}`
        : `${name} shared a harvest`;
  }
}

/** Said when a text is over the radio's limit: what is wrong and what to do. */
export const TOO_LONG_FOR_RADIO = 'Too long to send over the radio. Shorten it.';

/**
 * The live counter inside the text field, in the radio's own measure (bytes: a letter is one, an
 * emoji up to four): "11 of 200", or "Too long for the radio: 3 over" past the limit. A direct
 * message may have a lower limit (TEXT_MAX_BYTES).
 */
export function charactersLeft(
  text: string,
  direct = false,
): { left: number; text: string; over: boolean } {
  const { used, limit, left, over } = textRoom(text, direct);
  return {
    left,
    over,
    text: over ? `Too long for the radio: ${-left} over` : `${used} of ${limit}`,
  };
}

/** When the radio refused a send or a retry outright (no reason given). */
export const RADIO_DID_NOT_TAKE = 'Your radio didn’t take the message. Try again.';

/** When the radio gives no reason, or the reason is the radio itself. */
export const NOT_SENT = 'Not sent. Check your radio.';

/**
 * Why our message did not get through, in the hunter's words: what happened and what to do. No
 * channels or keys: radios "getting to know each other" is how two radios swap the node info a
 * direct message needs.
 */
export const SEND_PROBLEM_TEXT: Record<SendProblem, { direct: string; group: string }> = {
  'peer-unknown': {
    direct: 'Not delivered yet. Your radio is still getting to know theirs and will send it then.',
    group: NOT_SENT,
  },
  'peer-does-not-know-us': {
    direct: 'Not delivered. Their radio is still getting to know yours. Try again in a minute.',
    group: NOT_SENT,
  },
  unreadable: {
    direct:
      'Not delivered. Their radio couldn’t read it. Check you’re both in the same party or club.',
    group: NOT_SENT,
  },
  'no-answer': {
    direct: 'Not delivered. No answer from their radio. They may be out of range.',
    group: 'Not sent. No other radio answered. They may be out of range.',
  },
  busy: {
    direct: 'Not sent. Your radio is busy. Try again in a moment.',
    group: 'Not sent. Your radio is busy. Try again in a moment.',
  },
  'too-large': {
    direct: 'Not sent. Too long for the radio. Make it shorter.',
    group: 'Not sent. Too long for the radio. Make it shorter.',
  },
  radio: { direct: NOT_SENT, group: NOT_SENT },
};

/**
 * Under our own bubble (a text or a shared shape): "Sending…", then for a direct message
 * "Delivered" once the other radio has it, for a group "Delivered to 2 of 3"; or why it failed.
 */
export function deliveryText(item: TrackedItem): string | undefined {
  if (!item.mine) return undefined;
  const direct = directPeer(item.conversation) !== undefined;
  const delivered = item.delivered;
  const reached = (delivered?.to ?? 0) > 0;
  if (direct && reached) return 'Delivered';
  if (deliveryFailed(item)) {
    return item.problem ? SEND_PROBLEM_TEXT[item.problem][direct ? 'direct' : 'group'] : NOT_SENT;
  }
  if (direct) return item.sendState === 'sending' ? 'Sending…' : 'Sent';
  // M is who should get it as counted when it went out; a radio heard first by its receipt
  // still counts, so never "3 of 2".
  const of = delivered ? Math.max(delivered.of, delivered.to) : 0;
  if (delivered && of > 0 && (reached || item.sendState !== 'sending'))
    return `Delivered to ${delivered.to} of ${of}`;
  if (item.sendState === 'sending') return 'Sending…';
  return 'Sent';
}

/**
 * Our message failed and nobody is known to have it: the radio gave up (its ack can be lost) and
 * no receipt came back. Then the bubble offers Try again.
 */
export const deliveryFailed = (item: TrackedItem): boolean =>
  item.mine && item.sendState === 'failed' && !((item.delivered?.to ?? 0) > 0);

/** What a screen reader says for a bubble. */
export function bubbleLabel(item: Extract<ChatItem, { kind: 'text' }>, time: string): string {
  const who = item.mine ? 'You' : item.fromName;
  const where = item.place ? `, ${placeLabel(item.place)}` : '';
  const delivery = deliveryText(item);
  return `${who}${where}, ${time}: ${item.text}${delivery ? `. ${delivery}` : ''}`;
}
