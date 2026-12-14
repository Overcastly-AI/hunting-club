/**
 * FakeRadio and the phone's packets (FakeTransport.ts): QueueStatus and Routing answers, the text
 * rate limit, public-key direct messages and local AdminMessages, as stock firmware does them.
 */
import { fromBinary } from '@bufbuild/protobuf';
import { Channel, Mesh, Portnums } from '../protobufs';
import { PORT } from '../codec/ports';
import {
  BROADCAST_ADDR,
  DEFAULT_HOP_LIMIT,
  decodeAdmin,
  encodeFromRadio,
  encodeRouting,
} from '../codec/radio';
import {
  QUEUE_FULL_RES,
  PKI_EXEMPT_PORTS,
  hasKey,
  type AirReply,
  type AirResult,
} from './fakeRadioTypes';
import { FakeRadioAdmin } from './fakeRadioAdmin';

export abstract class FakeRadioPhone extends FakeRadioAdmin {
  protected abstract sendOurNodeInfo(
    to: number,
    channel: AirReply['channel'],
    requestId?: number,
  ): void;

  protected handlePhonePacket(p: Mesh.MeshPacket): void {
    const id = p.id || this.nextPacketId++;
    if (!this.queuePhonePacket(p, id)) return;

    if (p.payloadVariant.case !== 'decoded') return;
    const data = p.payloadVariant.value;

    // Local admin: the phone configuring its own radio.
    if (data.portnum === Portnums.PortNum.ADMIN_APP && (p.to === this.nodeNum || p.to === 0)) {
      this.handleLocalAdmin(p, id, data);
      return;
    }

    if (Number(data.portnum) === PORT.position && !this.position.fixedPosition) {
      // PositionModule: "Incoming update from MYSELF" becomes our position.
      try {
        this.localPosition = fromBinary(Mesh.PositionSchema, data.payload);
      } catch {
        // Not a position: firmware ignores it too.
      }
      if (p.to === this.nodeNum) return;
    }

    this.ackPhonePacket(p, id, this.transmitPhonePacket(p, id, data));
  }

  /** Router::send's checks and the TX queue; false when the packet goes no further. */
  private queuePhonePacket(p: Mesh.MeshPacket, id: number): boolean {
    if (this.rateLimitsText(p)) {
      // Stock firmware: QueueStatus res 0, then RATE_LIMIT_EXCEEDED, packet dropped.
      this.rateLimited.push(id);
      this.deliverQueueStatus(0, id);
      this.sendRouting(id, Mesh.Routing_Error.RATE_LIMIT_EXCEEDED, this.nodeNum);
      return false;
    }
    const encodeError = this.encodeError(p);
    if (encodeError !== undefined) {
      // Router::send: the packet is dropped with a NAK to the phone, and the error is the
      // QueueStatus result too (the phone reads QueueStatus first).
      this.deliverQueueStatus(encodeError, id);
      this.sendRouting(id, encodeError, this.nodeNum);
      return false;
    }
    const queueFull = this.txInFlight >= this.queueSize;
    const res = queueFull ? QUEUE_FULL_RES : this.queueStatusRes;
    if (res === 0) this.txInFlight++;
    this.deliverQueueStatus(res, id);
    if (res !== 0) return false;
    if (this.drainTxQueue) this.txInFlight--;
    return true;
  }

  private handleLocalAdmin(p: Mesh.MeshPacket, id: number, data: Mesh.Data): void {
    const admin = decodeAdmin(data.payload);
    if (this.refuseAdmin?.(admin)) {
      this.sendRouting(id, Mesh.Routing_Error.NO_RESPONSE, this.nodeNum);
      return;
    }
    this.applyAdmin(admin);
    if (data.wantResponse || p.wantAck) this.sendRouting(id, Mesh.Routing_Error.NONE, this.nodeNum);
  }

  private transmitPhonePacket(p: Mesh.MeshPacket, id: number, data: Mesh.Data): AirResult {
    const ch = this.channels[p.channel]!.settings!;
    const peerKey = this.usesPki(p) ? this.knownNodes.get(p.to)?.publicKey : undefined;

    if (!this.air) return { heard: [], replies: new Map() };
    return this.air.transmit(this, {
      from: this.nodeNum,
      to: p.to,
      id,
      hopStart: p.hopLimit || DEFAULT_HOP_LIMIT,
      wantAck: p.wantAck,
      channel: { name: ch.name, psk: ch.psk },
      data,
      ...(hasKey(peerKey)
        ? { pki: { senderKey: this.user.publicKey, recipientKey: peerKey } }
        : {}),
    });
  }

  private ackPhonePacket(p: Mesh.MeshPacket, id: number, sent: AirResult): void {
    const heardBy = sent.heard;

    if (!p.wantAck || this.ackMode === 'none') return;
    if (this.ackMode === 'nak') {
      this.sendRouting(id, Mesh.Routing_Error.MAX_RETRANSMIT, this.nodeNum);
      return;
    }
    if (p.to === BROADCAST_ADDR) {
      // Implicit ack: we heard a neighbour rebroadcast it (or there is no air to check).
      if (!this.air || heardBy.length > 0)
        this.sendRouting(id, Mesh.Routing_Error.NONE, this.nodeNum);
      else this.sendRouting(id, Mesh.Routing_Error.MAX_RETRANSMIT, this.nodeNum);
    } else if (!this.air) {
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
    const reply = sent.replies.get(p.to);
    if (!reply || this.channelIndexFor(reply.channel.name, reply.channel.psk) < 0) {
      this.sendRouting(id, Mesh.Routing_Error.MAX_RETRANSMIT, this.nodeNum);
      return;
    }
    this.sendRouting(id, reply.error, p.to);
    if (reply.error === Mesh.Routing_Error.PKI_UNKNOWN_PUBKEY && this.pki) {
      // ReliableRouter: "PKI decrypt failure, send a NodeInfo", so a retry can work.
      this.sendOurNodeInfo(p.to, reply.channel);
    }
  }

  /** Firmware public-key encrypts this phone packet (a direct message on a port that allows it). */
  protected usesPki(p: Mesh.MeshPacket): boolean {
    return (
      this.pki &&
      p.to !== BROADCAST_ADDR &&
      p.to !== this.nodeNum &&
      p.payloadVariant.case === 'decoded' &&
      !PKI_EXEMPT_PORTS.includes(Number(p.payloadVariant.value.portnum))
    );
  }

  /** Why Router::perhapsEncode would refuse this phone packet, if it would. */
  protected encodeError(p: Mesh.MeshPacket): Mesh.Routing_Error | undefined {
    if (p.payloadVariant.case !== 'decoded') return undefined;
    const data = p.payloadVariant.value;
    if (data.portnum === Portnums.PortNum.ADMIN_APP && (p.to === this.nodeNum || p.to === 0)) {
      return undefined; // Local admin never goes on the air.
    }
    const ch = this.channels[p.channel];
    if (!ch?.settings || ch.role === Channel.Channel_Role.DISABLED) {
      return Mesh.Routing_Error.NO_CHANNEL;
    }
    if (this.usesPki(p) && !hasKey(this.knownNodes.get(p.to)?.publicKey)) {
      // "Unknown public key for destination node, refusing to send legacy DM".
      return Mesh.Routing_Error.PKI_SEND_FAIL_PUBLIC_KEY;
    }
    return undefined;
  }

  /** A text from the phone inside the firmware's rate-limit window (accepted ones restart it). */
  protected rateLimitsText(p: Mesh.MeshPacket): boolean {
    if (p.payloadVariant.case !== 'decoded') return false;
    if (p.payloadVariant.value.portnum !== Portnums.PortNum.TEXT_MESSAGE_APP) return false;
    const now = Date.now();
    const last = this.lastPhoneTextAt;
    if (this.textRateLimitMs > 0 && last !== undefined && now - last < this.textRateLimitMs) {
      return true;
    }
    this.lastPhoneTextAt = now;
    return false;
  }

  protected deliverQueueStatus(res: number, meshPacketId: number): void {
    if (!this.sendQueueStatus) return;
    this.deliverRaw(
      encodeFromRadio({
        payloadVariant: {
          case: 'queueStatus',
          value: {
            res,
            free: Math.max(0, this.queueSize - this.txInFlight),
            maxlen: this.queueSize,
            meshPacketId,
          },
        },
      }),
    );
  }

  protected sendRouting(requestId: number, error: Mesh.Routing_Error, from: number): void {
    this.deliverRaw(
      encodeFromRadio({
        payloadVariant: {
          case: 'packet',
          value: {
            from,
            to: this.nodeNum,
            id: this.nextPacketId++,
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
