// Set-up shared by MeshClient's tests (direct messages included). Not for production code.

import type { FakeAirOptions, FakeRadio, FakeRadioOptions } from '../transports/FakeTransport';
import type { MeshLogger } from '../meshClientTypes';
import { NODES, connectedMesh } from './fixtures';

export const { alice: ALICE, bob: BOB, carol: CAROL } = NODES;

/** Alice's and Bob's radios, as `pair` hands them to its `before` step. */
export interface PairRadios {
  aliceRadio: FakeRadio;
  bobRadio: FakeRadio;
}

/**
 * Alice and Bob on one air, their phones connected. `before` runs after their radios have swapped
 * node info and before the phones connect (so the phones' node lists show what the radios hold).
 */
export async function pair(
  opts: {
    air?: FakeAirOptions;
    alice?: Partial<FakeRadioOptions>;
    bob?: Partial<FakeRadioOptions>;
  } = {},
  before: (radios: PairRadios) => void = () => undefined,
) {
  const { air, radios, clients } = await connectedMesh(
    [
      { nodeNum: ALICE, longName: 'Alice', ...opts.alice },
      { nodeNum: BOB, longName: 'Bob', ...opts.bob },
    ],
    {
      ...(opts.air ? { air: opts.air } : {}),
      beforeConnect: ([aliceRadio, bobRadio]) => before({ aliceRadio, bobRadio }),
    },
  );
  return {
    air,
    aliceRadio: radios[0],
    bobRadio: radios[1],
    alice: clients[0],
    bob: clients[1],
  };
}

/** A MeshClient logger that keeps the event names only, in order. */
export function eventLog(): { events: string[]; log: MeshLogger } {
  const events: string[] = [];
  return { events, log: (event) => events.push(event) };
}
