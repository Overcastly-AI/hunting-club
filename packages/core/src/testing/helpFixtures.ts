// Set-up shared by core's Ask for a Hand tests. Not for production code.

import { AppMessageType } from '@huntclub/mesh';
import { tick, type FakeAir } from '@huntclub/mesh/testing';
import { HelpRequester } from '../help';
import { packetsOnAir, type Phone } from './party';

export const HERE = { lat: 46.0123, lon: -94.0456 };

export function requester(p: Phone, getLocation = () => HERE as typeof HERE | undefined) {
  return new HelpRequester(p.ctx, { getLocation, checkIns: p.checkIns });
}

/**
 * `p`'s radio hears copy `copy` (0 = first) of its own latest Ask for a Hand relayed back to it,
 * one hop down: a relay, or a phone that missed the HelpEnded and keeps the request going round.
 */
export async function hearOwnRequestRelayed(air: FakeAir, p: Phone, copy: number): Promise<void> {
  const node = p.radio.nodeNum;
  const ours = packetsOnAir(air, AppMessageType.HelpRequest).filter(
    ({ message }) => message.sender === node,
  );
  const latest = ours.at(-1)?.message.id;
  const packetId = ours.filter(({ message }) => message.id === latest)[copy]?.packetId;
  const packet = air.log.find((x) => x.from === node && x.id === packetId);
  if (!packet) throw new Error(`no copy ${copy} of our Ask for a Hand on the air`);
  p.radio.receiveFromAir(packet, Math.max(0, packet.hopStart - 1));
  await tick(1_000);
}
