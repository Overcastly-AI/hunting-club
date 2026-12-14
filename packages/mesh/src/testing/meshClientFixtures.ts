// Set-up shared by MeshClient's tests. Not for production code.

import type { FakeAirOptions } from '../transports/FakeTransport';
import { NODES, connectedMesh } from './fixtures';

export const { alice: ALICE, bob: BOB, carol: CAROL } = NODES;

export async function pair(airOpts: FakeAirOptions = {}) {
  const { air, radios, clients } = await connectedMesh(
    [
      { nodeNum: ALICE, longName: 'Alice' },
      { nodeNum: BOB, longName: 'Bob' },
    ],
    { air: airOpts },
  );
  return {
    air,
    aliceRadio: radios[0],
    bobRadio: radios[1],
    alice: clients[0],
    bob: clients[1],
  };
}
