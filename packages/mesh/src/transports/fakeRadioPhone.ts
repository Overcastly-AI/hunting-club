/**
 * FakeRadio and the phone's packets (FakeTransport.ts): QueueStatus and Routing answers, the text
 * rate limit, the TX queue, public-key direct messages and local AdminMessages, as stock
 * firmware does them.
 *
 * Direct messages follow firmware 2.5+ (src/mesh/Router.cpp, ReliableRouter.cpp): they are
 * encrypted to the destination's public key from its NodeInfo, whatever channel either radio is
 * on. The sender's radio refuses one when it has no key for the destination
 * (PKI_SEND_FAIL_PUBLIC_KEY, as the QueueStatus result and a Routing reply). The destination's
 * answer (fakeRadioAir.ts) decides the Routing reply the phone gets; a reply the sender cannot
 * read ends in MAX_RETRANSMIT.
 */
import { fromBinary } from '@bufbuild/protobuf';
import { Admin, Channel, Mesh, Portnums } from '../protobufs';
import { PORT } from '../codec/ports';
import {
  BROADCAST_ADDR,
  DEFAULT_HOP_LIMIT,
  decodeAdmin,
  encodeFromRadio,
  encodeRouting,
} from '../codec/radio';
import type { FakeAir } from './fakeAir';
import {
  QUEUE_FULL_RES,
  PKI_EXEMPT_PORTS,
  hasKey,
  type AirPacket,
  type AirReply,
  type AirResult,
  type RadioControls,
} from './fakeRadioTypes';
import type { RadioState } from './fakeRadioState';
import type { PhoneLink } from './fakeRadioLink';

export interface PhonePacketsDeps {
  readonly state: RadioState;
  readonly controls: RadioControls;
  /** Sends bytes to the phone (fakeRadioLink.ts). */
  readonly link: Pick<PhoneLink, 'deliverRaw'>;
  /** Applies a local AdminMessage (fakeRadioAdmin.ts). */
  readonly applyAdmin: (a: Admin.AdminMessage) => void;
  /** Transmits on `air` as this radio. */
  readonly transmit: (air: FakeAir, p: AirPacket) => AirResult;
  /** Our node info straight to one node (fakeRadioAir.ts). */
  readonly sendOurNodeInfo: (to: number, channel: AirReply['channel']) => void;
}

export class PhonePackets {
  private readonly deps: PhonePacketsDeps;
  /** When the last text from the phone was accepted, on this connection. */
  private lastPhoneTextAt: number | undefined;

  constructor(deps: PhonePacketsDeps) {
    this.deps = deps;
  }

  /** A new connection: firmware's text rate limit is per connection. */
  newConnection(): void {
    this.lastPhoneTextAt = undefined;
  }

  handle(p: Mesh.MeshPacket): void {
    const state = this.deps.state;
    const id = p.id || state.nextId();
    if (!this.queuePhonePacket(p, id)) return;

    if (p.payloadVariant.case !== 'decoded') return;
    const data = p.payloadVariant.value;

    // Local admin: the phone configuring its own radio.
    if (data.portnum === Portnums.PortNum.ADMIN_APP && (p.to === state.nodeNum || p.to === 0)) {
      this.handleLocalAdmin(p, id, data);
      return;
    }

    if (Number(data.portnum) === PORT.position && !state.position.fixedPosition) {
      // PositionModule: "Incoming update from MYSELF" becomes our position.
      try {
        state.localPosition = fromBinary(Mesh.PositionSchema, data.payload);
      } catch {
        // Not a position: firmware ignores it too.
      }
      if (p.to === state.nodeNum) return;
    }

    this.ackPhonePacket(p, id, this.transmitPhonePacket(p, id, data));
  }

  /** Lets queued phone sends leave the TX queue (when drainTxQueue is false). */
  drain(): void {
    const state = this.deps.state;
    this.drainSilently();
    this.deps.link.deliverRaw(
      encodeFromRadio({
        payloadVariant: {
          case: 'queueStatus',
          value: { res: 0, free: state.queueSize, maxlen: state.queueSize, meshPacketId: 0 },
        },
      }),
    );
  }

  /** Empties the TX queue without a QueueStatus to the phone. */
  drainSilently(): void {
    this.deps.state.txInFlight = 0;
  }

  /** Router::send's checks and the TX queue; false when the packet goes no further. */
  private queuePhonePacket(p: Mesh.MeshPacket, id: number): boolean {
    const state = this.deps.state;
    if (this.rateLimitsText(p)) {
      // Stock firmware: QueueStatus res 0, then RATE_LIMIT_EXCEEDED, packet dropped.
      state.rateLimited.push(id);
      this.deliverQueueStatus(0, id);
      this.sendRouting(id, Mesh.Routing_Error.RATE_LIMIT_EXCEEDED, state.nodeNum);
      return false;
    }
    const encodeError = this.encodeError(p);
    if (encodeError !== undefined) {
      // Router::send: the packet is dropped with a NAK to the phone, and the error is the
      // QueueStatus result too (the phone reads QueueStatus first).
      this.deliverQueueStatus(encodeError, id);
      this.sendRouting(id, encodeError, state.nodeNum);
      return false;
    }
    const queueFull = state.txInFlight >= state.queueSize;
    const res = queueFull ? QUEUE_FULL_RES : this.deps.controls.queueStatusRes;
    if (res === 0) state.txInFlight++;
    this.deliverQueueStatus(res, id);
    if (res !== 0) return false;
    if (this.deps.controls.drainTxQueue) state.txInFlight--;
    return true;
  }

  private handleLocalAdmin(p: Mesh.MeshPacket, id: number, data: Mesh.Data): void {
    const state = this.deps.state;
    const admin = decodeAdmin(data.payload);
    if (this.deps.controls.refuseAdmin?.(admin)) {
      this.sendRouting(id, Mesh.Routing_Error.NO_RESPONSE, state.nodeNum);
      return;
    }
    this.deps.applyAdmin(admin);
    if (data.wantResponse || p.wantAck)
      this.sendRouting(id, Mesh.Routing_Error.NONE, state.nodeNum);
  }

  private transmitPhonePacket(p: Mesh.MeshPacket, id: number, data: Mesh.Data): AirResult {
    const state = this.deps.state;
    const ch = state.channels[p.channel]!.settings!;
    const peerKey = this.usesPki(p) ? state.knownNodes.get(p.to)?.publicKey : undefined;

    if (!state.air) return { heard: [], replies: new Map() };
    return this.deps.transmit(state.air, {
      from: state.nodeNum,
      to: p.to,
      id,
      hopStart: p.hopLimit || DEFAULT_HOP_LIMIT,
      wantAck: p.wantAck,
      channel: { name: ch.name, psk: ch.psk },
      data,
      ...(hasKey(peerKey)
        ? { pki: { senderKey: state.user.publicKey, recipientKey: peerKey } }
        : {}),
    });
  }

  private ackPhonePacket(p: Mesh.MeshPacket, id: number, sent: AirResult): void {
    const state = this.deps.state;
    const { ackMode } = this.deps.controls;
    const heardBy = sent.heard;

    if (!p.wantAck || ackMode === 'none') return;
    if (ackMode === 'nak') {
      this.sendRouting(id, Mesh.Routing_Error.MAX_RETRANSMIT, state.nodeNum);
      return;
    }
    if (p.to === BROADCAST_ADDR) {
      // Implicit ack: we heard a neighbour rebroadcast it (or there is no air to check).
      if (!state.air || heardBy.length > 0)
        this.sendRouting(id, Mesh.Routing_Error.NONE, state.nodeNum);
      else this.sendRouting(id, Mesh.Routing_Error.MAX_RETRANSMIT, state.nodeNum);
    } else if (!state.air) {
      this.sendRouting(id, Mesh.Routing_Error.NONE, p.to);
    } else {
      this.directAck(p, id, sent);
    }
  }

  /**
   * The destination's ack or error, if we can read the channel it came back on; else our
   * radio retries and gives up.
   */
  private directAck(p: Mesh.MeshPacket, id: number, sent: AirResult): void {
    const state = this.deps.state;
    const reply = sent.replies.get(p.to);
    if (!reply || state.channelIndexFor(reply.channel.name, reply.channel.psk) < 0) {
      this.sendRouting(id, Mesh.Routing_Error.MAX_RETRANSMIT, state.nodeNum);
      return;
    }
    this.sendRouting(id, reply.error, p.to);
    if (reply.error === Mesh.Routing_Error.PKI_UNKNOWN_PUBKEY && state.pki) {
      // ReliableRouter: "PKI decrypt failure, send a NodeInfo", so a retry can work.
      this.deps.sendOurNodeInfo(p.to, reply.channel);
    }
  }

  /** Firmware public-key encrypts this phone packet (a direct message on a port that allows it). */
  private usesPki(p: Mesh.MeshPacket): boolean {
    const state = this.deps.state;
    return (
      state.pki &&
      p.to !== BROADCAST_ADDR &&
      p.to !== state.nodeNum &&
      p.payloadVariant.case === 'decoded' &&
      !PKI_EXEMPT_PORTS.includes(Number(p.payloadVariant.value.portnum))
    );
  }

  /** Why Router::perhapsEncode would refuse this phone packet, if it would. */
  private encodeError(p: Mesh.MeshPacket): Mesh.Routing_Error | undefined {
    const state = this.deps.state;
    if (p.payloadVariant.case !== 'decoded') return undefined;
    const data = p.payloadVariant.value;
    if (data.portnum === Portnums.PortNum.ADMIN_APP && (p.to === state.nodeNum || p.to === 0)) {
      return undefined; // Local admin never goes on the air.
    }
    const ch = state.channels[p.channel];
    if (!ch?.settings || ch.role === Channel.Channel_Role.DISABLED) {
      return Mesh.Routing_Error.NO_CHANNEL;
    }
    if (this.usesPki(p) && !hasKey(state.knownNodes.get(p.to)?.publicKey)) {
      // "Unknown public key for destination node, refusing to send legacy DM".
      return Mesh.Routing_Error.PKI_SEND_FAIL_PUBLIC_KEY;
    }
    return undefined;
  }

  /** A text from the phone inside the firmware's rate-limit window (accepted ones restart it). */
  private rateLimitsText(p: Mesh.MeshPacket): boolean {
    if (p.payloadVariant.case !== 'decoded') return false;
    if (p.payloadVariant.value.portnum !== Portnums.PortNum.TEXT_MESSAGE_APP) return false;
    const now = Date.now();
    const last = this.lastPhoneTextAt;
    const limit = this.deps.controls.textRateLimitMs;
    if (limit > 0 && last !== undefined && now - last < limit) return true;
    this.lastPhoneTextAt = now;
    return false;
  }

  private deliverQueueStatus(res: number, meshPacketId: number): void {
    const state = this.deps.state;
    if (!this.deps.controls.sendQueueStatus) return;
    this.deps.link.deliverRaw(
      encodeFromRadio({
        payloadVariant: {
          case: 'queueStatus',
          value: {
            res,
            free: Math.max(0, state.queueSize - state.txInFlight),
            maxlen: state.queueSize,
            meshPacketId,
          },
        },
      }),
    );
  }

  private sendRouting(requestId: number, error: Mesh.Routing_Error, from: number): void {
    this.deps.link.deliverRaw(
      encodeFromRadio({
        payloadVariant: {
          case: 'packet',
          value: {
            from,
            to: this.deps.state.nodeNum,
            id: this.deps.state.nextId(),
            channel: 0,
            payloadVariant: {
              case: 'decoded',
              value: {
                portnum: Portnums.PortNum.ROUTING_APP,
                payload: encodeRouting(error),
                requestId,
              },
            },
          },
        },
      }),
    );
  }
}
