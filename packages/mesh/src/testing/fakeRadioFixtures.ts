// Set-up for FakeRadio's own tests: a bare phone end that writes ToRadio bytes and reads what the
// radio sends back (no MeshClient in between), and the state and controls its parts' unit tests
// build them on. Tests that use it run with Jest fake timers.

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
import { RadioState } from '../transports/fakeRadioState';
import { radioControls, type RadioControls } from '../transports/fakeRadioTypes';
import { NODES, tick } from './fixtures';

/** A Routing answer the phone got: for which packet, the error, and the node that sent it. */
export interface RoutingSeen {
  requestId: number;
  error: Mesh.Routing_Error;
  from: number;
}

/** What the phone has seen in the FromRadio frames it got. */
export interface FramesSeen {
  readonly frames: Mesh.FromRadio[];
  /** MeshPackets the radio handed the phone, Routing answers left out. */
  packets(): Mesh.MeshPacket[];
  routing(): RoutingSeen[];
  queueStatus(): Mesh.QueueStatus[];
}

/** What a phone connected to a FakeRadio has seen, and how it writes to it. */
export interface PhoneEnd extends FramesSeen {
  readonly statuses: LinkStatus[];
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

/** Reads `frames` (filled as the phone gets them) as the phone sees them. */
export function framesSeen(frames: Mesh.FromRadio[] = []): FramesSeen {
  const all = () =>
    frames.flatMap((f) => (f.payloadVariant.case === 'packet' ? [f.payloadVariant.value] : []));
  return {
    frames,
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
  };
}

/** A phone end's receiving side: `receive` takes the bytes a radio sends it. */
export function phoneFrames(): FramesSeen & { receive: (bytes: Uint8Array) => void } {
  const seen = framesSeen();
  return {
    ...seen,
    receive: (bytes) => {
      const f = decodeFromRadio(bytes);
      if (f) seen.frames.push(f);
    },
  };
}

/** Connects a phone end to `radio` and runs the handshake. */
export async function phoneOn(radio: FakeRadio): Promise<PhoneEnd> {
  const seen = phoneFrames();
  const statuses: LinkStatus[] = [];
  radio.onFromRadio(seen.receive);
  radio.onStatus((s) => statuses.push(s));
  const phone: PhoneEnd = {
    ...framesSeen(seen.frames),
    statuses,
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

/** A radio's state on its own (Alice's by default), for the unit tests of its parts. */
export const radioState = (opts: Partial<FakeRadioOptions> = {}): RadioState =>
  new RadioState({ nodeNum: NODES.alice, ...opts });

/** A radio's controls with FakeRadio's defaults, and `overrides`. */
export const controlsWith = (overrides: Partial<RadioControls> = {}): RadioControls => ({
  ...radioControls({ nodeNum: NODES.alice }),
  ...overrides,
});

/** A radio (Alice's by default) with a phone end that has finished the handshake. */
export async function radioWithPhone(
  opts: Partial<FakeRadioOptions> = {},
): Promise<{ radio: FakeRadio; phone: PhoneEnd }> {
  const radio = new FakeRadio({ nodeNum: NODES.alice, ...opts });
  return { radio, phone: await phoneOn(radio) };
}
