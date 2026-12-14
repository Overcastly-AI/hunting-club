// A test club's radio key, and helpers for its radios on the air. Not for production code.
import { PORT, base64UrlEncode, clubChannelSet } from '@huntclub/mesh';

/** The test club's channel set (a fixed key). */
export const CLUB = clubChannelSet(base64UrlEncode(new Uint8Array(32).fill(0x2a)));

/** How many positions `node` sent over the air. */
export const positionsFrom = (
  air: { log: { from: number; data: { portnum: number } }[] },
  node: number,
) => air.log.filter((p) => p.from === node && Number(p.data.portnum) === PORT.position).length;
