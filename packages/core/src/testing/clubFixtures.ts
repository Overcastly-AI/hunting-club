// A test club's radio key, and helpers for its radios on the air. Not for production code.
import { PORT, base64UrlEncode, clubChannelSet } from '@huntclub/mesh';
import { tick } from '@huntclub/mesh/testing';

/** The test club's channel set (a fixed key). */
export const CLUB = clubChannelSet(base64UrlEncode(new Uint8Array(32).fill(0x2a)));

/** Advances fake time until the promise settles. */
export async function settle<T>(p: Promise<T>, ms = 30_000): Promise<T> {
  let done = false;
  const out = p.finally(() => (done = true));
  out.catch(() => {});
  for (let t = 0; t < ms && !done; t += 500) await tick(500);
  return out;
}

/** How many positions `node` sent over the air. */
export const positionsFrom = (
  air: { log: { from: number; data: { portnum: number } }[] },
  node: number,
) => air.log.filter((p) => p.from === node && Number(p.data.portnum) === PORT.position).length;
