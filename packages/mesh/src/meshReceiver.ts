/**
 * MeshClient receiving (MeshClient.ts): live packets from the mesh, de-duplicated by (from, packet
 * id) and app-port messages by (sender, message id); Routing acks and naks matched to what we
 * sent (a direct message settles on the destination's own ack); traceroute answers.
 */
import { fromBinary } from '@bufbuild/protobuf';
import { SECOND_MS, positionTakenAt } from '@huntclub/shared';
import { Mesh, Portnums } from './protobufs';
import { PORT } from './codec/ports';
import { BROADCAST_ADDR, PUBLIC_KEY_BYTES } from './codec/radio';
import { HUNTCLUB_PORT, appMessageKey, tryDecodeAppMessage } from './codec/appPort';
import { decodeDeviceMetrics } from './codec/telemetry';
import { decodeRouteReport } from './codec/traceroute';
import { packetKey } from './dedup';
import { decodeUtf8, type TimerHandle } from './runtime';
import { routingProblem, routingReason } from './delivery';
import { MeshLink } from './meshLink';
import type { TracerouteResult, PositionEvent, HeardEvent, AckEvent } from './meshClientTypes';

export abstract class MeshReceiver extends MeshLink {
  protected lastTracerouteAt = Number.NEGATIVE_INFINITY;
  protected pendingTraceroute:
    | {
        id: number;
        to: number;
        deadline: number;
        timer: TimerHandle;
        resolve: (r: TracerouteResult) => void;
      }
    | undefined;

  /** The answer to our traceroute: the request's id comes back as request_id, from the node. */
  protected handleTraceroute(p: Mesh.MeshPacket, data: Mesh.Data): void {
    const pending = this.pendingTraceroute;
    if (!pending || data.requestId !== pending.id || p.from >>> 0 !== pending.to) return;
    const report = decodeRouteReport(data.payload);
    if (!report) return;
    this.log('rx.traceroute', { from: p.from, relays: report.towards.relays.length });
    pending.resolve({ status: 'answered', report });
  }

  protected handlePacket(p: Mesh.MeshPacket): void {
    if (p.payloadVariant.case !== 'decoded') return; // Not for a channel we have.
    if (p.id !== 0 && !this.packetDedup.checkAndAdd(packetKey(p.from, p.id))) {
      this.log('rx.duplicate', { from: p.from, id: p.id });
      return;
    }
    const data = p.payloadVariant.value;
    const meta = rxMetaOf(p);
    this.log('rx.packet', {
      from: p.from,
      id: p.id,
      portnum: data.portnum,
      size: data.payload.length,
      pki: p.pkiEncrypted,
    });
    if (p.from !== this._myNodeNum && p.from !== 0) {
      this.noteHeard(p, meta, data.portnum);
      this.emit('heard', { ...meta, portnum: data.portnum });
    }
    this.handlePort(p, data, meta);
  }

  /** A live packet from another node: when and how well we heard it, on its node record. */
  private noteHeard(p: Mesh.MeshPacket, meta: RxMeta, portnum: Portnums.PortNum): void {
    const n = this.nodes.get(p.from);
    if (!n && portnum === Portnums.PortNum.ROUTING_APP) return;
    const rec = n ?? { num: p.from };
    // A radio with no GPS and no time from a phone stamps rx_time 0: we heard it now.
    rec.lastHeard = meta.rxTime || Math.floor(this.now() / 1000);
    // A packet that came over our radio's LoRa receiver (it carries an RSSI) and not partly
    // over the internet: its SNR and RSSI go together, 0 being a real reading.
    if (meta.rxRssi !== undefined && !p.viaMqtt) {
      rec.snr = p.rxSnr;
      rec.rssi = meta.rxRssi;
    } else if (p.rxSnr) {
      rec.snr = p.rxSnr;
      delete rec.rssi;
    }
    if (meta.hopsAway !== undefined) rec.hopsAway = meta.hopsAway;
    if (!p.pkiEncrypted) rec.channel = p.channel;
    this.nodes.set(p.from, rec);
  }

  private handlePort(p: Mesh.MeshPacket, data: Mesh.Data, meta: RxMeta): void {
    switch (data.portnum as number) {
      case PORT.routing:
        return this.handleRouting(p, data);
      case PORT.text:
        return this.emit('text', {
          ...meta,
          text: decodeUtf8(data.payload),
          isDirect: p.to !== BROADCAST_ADDR && p.to === this._myNodeNum,
        });
      case PORT.position:
        return this.handlePosition(p, data, meta);
      case PORT.telemetry:
        return this.handleTelemetry(p, data);
      case PORT.nodeInfo:
        return this.handleNodeInfo(p, data);
      case PORT.traceroute:
        return this.handleTraceroute(p, data);
      case HUNTCLUB_PORT:
        return this.handleAppPacket(p, data, meta);
      default:
        return;
    }
  }

  private handlePosition(p: Mesh.MeshPacket, data: Mesh.Data, meta: RxMeta): void {
    const position = safeDecode(Mesh.PositionSchema, data.payload);
    if (!position) return;
    this.updateNode(p.from, (n) => {
      n.position = position;
      // An old fix sent or relayed late is dated by its own time, never as heard just now.
      n.positionAt = positionTakenAt(position.time * SECOND_MS, this.now());
    });
    // Heard live: kept again (the map decides whether to draw it).
    this.positionForgottenAt.delete(p.from);
    const ev: PositionEvent = { ...meta, position };
    if (position.latitudeI !== undefined && position.longitudeI !== undefined) {
      ev.lat = position.latitudeI / 1e7;
      ev.lon = position.longitudeI / 1e7;
    }
    this.emit('position', ev);
  }

  private handleTelemetry(p: Mesh.MeshPacket, data: Mesh.Data): void {
    const metrics = decodeDeviceMetrics(data.payload);
    if (!metrics) return;
    const num = this.originOf(p);
    if (!num) return;
    this.updateNode(num, (n) => {
      n.deviceMetrics = metrics;
      n.deviceMetricsAt = this.now();
    });
  }

  private handleNodeInfo(p: Mesh.MeshPacket, data: Mesh.Data): void {
    const user = safeDecode(Mesh.UserSchema, data.payload);
    if (!user) return;
    this.updateNode(p.from, (n) => {
      // Like the radio's node DB: a public key, once known, is never replaced by another
      // (firmware NodeDB::updateUser). Mirror that so hasPublicKey tells what the radio has.
      const known = n.user?.publicKey;
      if (known?.length === PUBLIC_KEY_BYTES) user.publicKey = known;
      n.user = user;
    });
  }

  private handleAppPacket(p: Mesh.MeshPacket, data: Mesh.Data, meta: RxMeta): void {
    const message = tryDecodeAppMessage(data.payload);
    if (!message) {
      this.log('rx.appMessageInvalid', { from: p.from, id: p.id, size: data.payload.length });
      return;
    }
    // A message speaks only for the node that sent it (firmware sets `from` on what a phone
    // sends): never a CheckOut or HelpEnded for someone else. No message type is sent for
    // another node; one about another hunter names them in `subject`.
    if (message.sender !== this.originOf(p)) {
      this.log('rx.appMessageSenderMismatch', { from: p.from, id: p.id });
      return;
    }
    const first = this.appDedup.checkAndAdd(appMessageKey(message));
    this.emit(first ? 'appMessage' : 'appMessageRepeat', { ...meta, message });
  }

  protected handleRouting(p: Mesh.MeshPacket, data: Mesh.Data): void {
    if (!data.requestId) return;
    const routing = safeDecode(Mesh.RoutingSchema, data.payload);
    if (!routing || routing.variant.case !== 'errorReason') return;
    const code = routing.variant.value;
    const item =
      this.awaitingAck.get(data.requestId) ?? this.awaitingQueueStatus.get(data.requestId);
    if (code === Mesh.Routing_Error.NONE) {
      const ack: AckEvent = {
        packetId: data.requestId,
        by: p.from,
        implicit: p.from === this._myNodeNum,
      };
      this.log('rx.ack', { id: data.requestId, implicit: ack.implicit });
      // A direct message to another node is delivered only when that node acks it. Our radio
      // also reports an implicit ack when it hears a relay pass the message on, and an ack from
      // any other node is not the destination's: keep waiting.
      const notByDestination =
        item !== undefined && this.isRemoteDirect(item) && p.from !== item.to;
      if (item && !notByDestination) {
        this.finish(item, { status: 'acked', by: ack.by, implicit: ack.implicit });
      }
      this.emit('ack', ack);
    } else {
      const reason = routingReason(code);
      const problem = routingProblem(code, p.from === this._myNodeNum);
      this.log('rx.nak', { id: data.requestId, code });
      if (item) this.finish(item, { status: 'failed', code, reason, problem });
      this.emit('nak', { packetId: data.requestId, code, reason, problem, by: p.from });
    }
  }
}

function safeDecode<T extends Parameters<typeof fromBinary>[0]>(schema: T, bytes: Uint8Array) {
  try {
    return fromBinary<T>(schema, bytes);
  } catch {
    return undefined;
  }
}

/** What every received packet's event says of how it was heard. */
type RxMeta = Omit<HeardEvent, 'portnum'>;

function rxMetaOf(p: Mesh.MeshPacket): RxMeta {
  const meta: RxMeta = {
    packetId: p.id,
    from: p.from,
    to: p.to,
    channel: p.channel,
    rxTime: p.rxTime ?? 0,
    rxSnr: p.rxSnr,
  };
  if (p.rxRssi !== undefined) meta.rxRssi = p.rxRssi;
  if (p.hopStart && p.hopStart >= p.hopLimit) meta.hopsAway = p.hopStart - p.hopLimit;
  if (p.pkiEncrypted) meta.pkiEncrypted = true;
  return meta;
}
