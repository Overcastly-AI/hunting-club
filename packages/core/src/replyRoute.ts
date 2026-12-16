/**
 * Where an answer to a packet goes (a Receipt, our answer to an Ask for a Hand): back on the
 * channel it came on, so the sender's group hears it, or, when it came to us alone (a direct
 * message), to its sender alone. Channel 0 is not everyone's group: in a club party, a party
 * member outside the club hears only the party's channel, and a direct message can come from a
 * radio on no channel of ours. Kept with an answer still being sent, so a relaunch sends it the
 * same way.
 */
import { isRecord } from '@huntclub/shared';
import type { TextEvent } from '@huntclub/mesh';

/** Spread into an answer's send options (none kept: channel 0, to everyone). */
export interface ReplyRoute {
  /** The channel index on our radio the packet came on. */
  channel: number;
  /** Its sender, when it came to us alone: the answer goes to them alone. */
  to?: number;
}

/** The packet fields that say where it came from. */
export type Arrival = Pick<TextEvent, 'from' | 'to' | 'channel'>;

/** How to answer a packet that reached our node `myNodeNum`. */
export function replyRouteOf(packet: Arrival, myNodeNum: number): ReplyRoute {
  const direct = myNodeNum !== 0 && packet.to === myNodeNum;
  return direct ? { channel: packet.channel, to: packet.from } : { channel: packet.channel };
}

/** A route as kept on the phone (the safety snapshot). */
export const isReplyRoute = (value: unknown): value is ReplyRoute =>
  isRecord(value) &&
  Number.isInteger(value.channel) &&
  (value.to === undefined || Number.isInteger(value.to));
