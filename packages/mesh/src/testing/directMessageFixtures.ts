// Set-up shared by the direct message tests. Not for production code.

import { MeshClient } from '../MeshClient';
import { FakeAir, FakeRadio } from '../transports/FakeTransport';
import { NODES, createClient, tick } from './fixtures';
import { FIRMWARE_TEXT_RATE_LIMIT_MS } from '../firmware';

export const { alice: ALICE, bob: BOB } = NODES;

export type RadioSetup = ConstructorParameters<typeof FakeRadio>[0];

/**
 * Alice and Bob on one air; `before` runs after their radios have swapped node info and before
 * the phones connect (so the phones' node lists show what the radios hold).
 */
export async function pair(
  opts: { alice?: Partial<RadioSetup>; bob?: Partial<RadioSetup> } = {},
  before: (radios: { aliceRadio: FakeRadio; bobRadio: FakeRadio }) => void = () => undefined,
) {
  const aliceRadio = new FakeRadio({ nodeNum: ALICE, longName: 'Alice', ...opts.alice });
  const bobRadio = new FakeRadio({ nodeNum: BOB, longName: 'Bob', ...opts.bob });
  const air = new FakeAir().attach(aliceRadio, bobRadio);
  before({ aliceRadio, bobRadio });
  const alice = createClient(aliceRadio);
  const bob = createClient(bobRadio);
  await alice.connect();
  await bob.connect();
  await tick();
  return { air, aliceRadio, bobRadio, alice, bob };
}

/** Long enough for the client's spacing between two texts (the firmware's rate limit). */
export const TEXT_GAP = FIRMWARE_TEXT_RATE_LIMIT_MS + 1_000;

export const sendDirect = (from: MeshClient, to: number, text = 'Meet at the truck') =>
  from.sendText(text, { to, wantAck: true });
