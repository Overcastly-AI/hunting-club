// Set-up shared by the unit tests of MeshClient's collaborators (nodeDb, link, sendQueue, ...).
// Not for production code. Tests that use it run with Jest fake timers (testing/timers.ts).

import { create } from '@bufbuild/protobuf';
import { Mesh, Portnums } from '../protobufs';
import { BROADCAST_ADDR } from '../codec/radio';
import { defaultTimers } from '../runtime';
import type { ClientContext } from '../meshClientContext';
import type { MeshClientEvents, SendHandle } from '../meshClientTypes';
import { newOutgoing, type Outgoing, type SendPacketInit } from '../outgoing';
import type { InjectedPacketFields } from '../transports/FakeTransport';
import { eventLog } from './meshClientFixtures';
import { NODES } from './fixtures';
import { seededRandom } from './seededRandom';

/** One event a collaborator emitted, with its payload. */
export type Emitted = {
  [K in keyof MeshClientEvents]: { event: K; payload: MeshClientEvents[K] };
}[keyof MeshClientEvents];

/** A collaborator's context on Jest's timers, keeping what it logs and emits in order. */
export function testContext(): ClientContext & { events: string[]; emitted: Emitted[] } {
  const { events, log } = eventLog();
  const emitted: Emitted[] = [];
  return {
    timers: defaultTimers,
    now: () => Date.now(),
    log,
    emit: (event, payload) => emitted.push({ event, payload } as Emitted),
    events,
    emitted,
  };
}

/** The payloads of one event in `emitted`. */
export function emittedOf<K extends keyof MeshClientEvents>(
  emitted: readonly Emitted[],
  event: K,
): MeshClientEvents[K][] {
  return emitted.filter((e) => e.event === event).map((e) => e.payload as MeshClientEvents[K]);
}

/** A packet from Alice's phone (seeded ids), as the send queue gets it, and its handle. */
export function outgoing(
  init: Partial<SendPacketInit> = {},
  random = seededRandom(1),
): { item: Outgoing; handle: SendHandle } {
  return newOutgoing(
    { portnum: Portnums.PortNum.TEXT_MESSAGE_APP, payload: new Uint8Array([1]), ...init },
    { random, myNodeNum: NODES.alice, hopLimit: undefined },
  );
}

/** What a settled SendHandle reports, or 'pending'. */
export async function settledResult(handle: SendHandle): Promise<unknown> {
  const pending = Symbol('pending');
  const r = await Promise.race([handle.result, Promise.resolve(pending)]);
  return r === pending ? 'pending' : r;
}

/** A decoded live packet from `from` on `portnum`. */
export function livePacket(
  from: number,
  portnum: number,
  payload: Uint8Array,
  fields: InjectedPacketFields & { requestId?: number } = {},
): Mesh.MeshPacket {
  const { requestId, ...rest } = fields;
  return create(Mesh.MeshPacketSchema, {
    from,
    to: BROADCAST_ADDR,
    id: 1,
    ...rest,
    payloadVariant: {
      case: 'decoded',
      value: { portnum: portnum as Portnums.PortNum, payload, requestId: requestId ?? 0 },
    },
  });
}
