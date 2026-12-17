// A bare phone end for FakeRadio's own tests: it writes ToRadio bytes and reads what the radio
// sends back, with no MeshClient in between. Tests that use it run with Jest fake timers.

import { create, fromBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { Admin, Mesh, Portnums } from '../protobufs';
import {
  BROADCAST_ADDR,
  decodeFromRadio,
  encodeAdmin,
  encodePacket,
  wantConfig,
  type DataPacketInit,
} from '../codec/radio';
import type { LinkStatus } from '../transport';
import { encodeUtf8 } from '../runtime';
import {
  FakeRadio,
  TEST_PSK,
  type AirPacket,
  type FakeRadioOptions,
} from '../transports/FakeTransport';
import { NODES, tick } from './fixtures';

/** A Routing answer the phone got: for which packet, the error, and the node that sent it. */
export interface RoutingSeen {
  requestId: number;
  error: Mesh.Routing_Error;
  from: number;
}

/** What a phone connected to a FakeRadio has seen, and how it writes to it. */
export interface PhoneEnd {
  readonly frames: Mesh.FromRadio[];
  readonly statuses: LinkStatus[];
  /** MeshPackets the radio handed the phone, Routing answers left out. */
  packets(): Mesh.MeshPacket[];
  routing(): RoutingSeen[];
  queueStatus(): Mesh.QueueStatus[];
  /** Writes a want_config_id and waits for the dump. */
  handshake(nonce?: number): Promise<void>;
  /** Writes a data packet and lets the radio answer. */
  send(init: DataPacketInit): Promise<void>;
  /** Writes a local AdminMessage to the radio (want_response set) and lets it answer. */
  admin(msg: MessageInitShape<typeof Admin.AdminMessageSchema>, id?: number): Promise<void>;
}

const decoded = (p: Mesh.MeshPacket): Mesh.Data | undefined =>
  p.payloadVariant.case === 'decoded' ? p.payloadVariant.value : undefined;

const isRouting = (p: Mesh.MeshPacket) => decoded(p)?.portnum === Portnums.PortNum.ROUTING_APP;

/** A text the phone writes (id 0: the radio picks one). */
export const textPacket = (id: number, extra: Partial<DataPacketInit> = {}): DataPacketInit => ({
  id,
  portnum: Portnums.PortNum.TEXT_MESSAGE_APP,
  payload: encodeUtf8('hi'),
  ...extra,
});

/** A text on the air from Bob to everyone on the Test channel, with want_ack. */
export const airPacket = (fields: Partial<AirPacket> = {}): AirPacket => ({
  from: NODES.bob,
  to: BROADCAST_ADDR,
  id: 1,
  hopStart: 3,
  wantAck: true,
  channel: { name: 'Test', psk: TEST_PSK },
  data: create(Mesh.DataSchema, { portnum: Portnums.PortNum.TEXT_MESSAGE_APP }),
  ...fields,
});

/** Connects a phone end to `radio` and runs the handshake. */
export async function phoneOn(radio: FakeRadio): Promise<PhoneEnd> {
  const frames: Mesh.FromRadio[] = [];
  const statuses: LinkStatus[] = [];
  radio.onFromRadio((b) => {
    const f = decodeFromRadio(b);
    if (f) frames.push(f);
  });
  radio.onStatus((s) => statuses.push(s));
  const all = () =>
    frames.flatMap((f) => (f.payloadVariant.case === 'packet' ? [f.payloadVariant.value] : []));
  const phone: PhoneEnd = {
    frames,
    statuses,
    packets: () => all().filter((p) => !isRouting(p)),
    routing: () =>
      all()
        .filter(isRouting)
        .map((p) => ({
          requestId: decoded(p)!.requestId,
          error: (fromBinary(Mesh.RoutingSchema, decoded(p)!.payload).variant.value ??
            0) as Mesh.Routing_Error,
          from: p.from,
        })),
    queueStatus: () =>
      frames.flatMap((f) =>
        f.payloadVariant.case === 'queueStatus' ? [f.payloadVariant.value] : [],
      ),
    handshake: async (nonce = 7) => {
      await radio.write(wantConfig(nonce));
      await tick();
    },
    send: async (init) => {
      await radio.write(encodePacket(init));
      await tick();
    },
    admin: (msg, id = 900) =>
      phone.send({
        id,
        to: radio.nodeNum,
        portnum: Portnums.PortNum.ADMIN_APP,
        payload: encodeAdmin(msg),
        wantResponse: true,
      }),
  };
  await radio.connect();
  await phone.handshake();
  return phone;
}

/** A radio (Alice's by default) with a phone end that has finished the handshake. */
export async function radioWithPhone(
  opts: Partial<FakeRadioOptions> = {},
): Promise<{ radio: FakeRadio; phone: PhoneEnd }> {
  const radio = new FakeRadio({ nodeNum: NODES.alice, ...opts });
  return { radio, phone: await phoneOn(radio) };
}
