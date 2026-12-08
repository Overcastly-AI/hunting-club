/**
 * How long a text may be: one rule, in UTF-8 bytes (what the radio counts), for every screen on
 * iOS and Android. An emoji or an accented letter takes more than one byte, so a character count
 * can pass a text the radio then refuses.
 */
import { MAX_DATA_PAYLOAD_BYTES } from './codec/radio';
import { MAX_TEXT_CHARS } from './domain';
import { encodeUtf8 } from './runtime';

/**
 * What firmware 2.5+ adds to a direct message it encrypts to the other radio's public key (its
 * MESHTASTIC_PKC_OVERHEAD: an 8-byte auth tag and a 4-byte nonce), out of the same packet.
 */
export const PKI_OVERHEAD_BYTES = 12;

/**
 * The most a text may take, in UTF-8 bytes: 200 (the stock Meshtastic apps' limit, and never more
 * than the chat table's 200-character check holds), and for a direct message never more than what
 * is left of a packet after the encryption overhead. A limit derived here can only go down.
 */
export const TEXT_MAX_BYTES = {
  group: Math.min(MAX_TEXT_CHARS, MAX_DATA_PAYLOAD_BYTES),
  direct: Math.min(MAX_TEXT_CHARS, MAX_DATA_PAYLOAD_BYTES - PKI_OVERHEAD_BYTES),
} as const;

/** A text's size against its limit: `left` below 0 is too long to send over the radio. */
export interface TextRoom {
  used: number;
  limit: number;
  left: number;
  over: boolean;
}

/** How much of the radio's limit `text` uses, as sent to a group or in a direct message. */
export function textRoom(text: string, direct: boolean): TextRoom {
  const used = encodeUtf8(text).length;
  const limit = direct ? TEXT_MAX_BYTES.direct : TEXT_MAX_BYTES.group;
  return { used, limit, left: limit - used, over: used > limit };
}
