/**
 * MeshClient receiving (MeshClient.ts): live packets from the mesh, de-duplicated by (from, packet
 * id) and app-port messages by (sender, message id); Routing acks and naks handed to the send
 * queue to match to what we sent (a direct message settles on the destination's own ack);
 * traceroute answers handed to the traceroute tracker.
 */
import { fromBinary } from '@bufbuild/protobuf';
import { SECOND_MS, positionTakenAt } from '@huntclub/shared';
import { Mesh, Portnums } from './protobufs';
import { PORT } from './codec/ports';
import { BROADCAST_ADDR, PUBLIC_KEY_BYTES } from './codec/radio';
import {
  HUNTCLUB_PORT,
  appMessageKey,
  tryDecodeAppMessage,
  type AppMessage,
} from './codec/appPort';
import { decodeDeviceMetrics } from './codec/telemetry';
import { DedupCache, packetKey } from './dedup';
import { decodeUtf8 } from './runtime';
import { routingProblem, routingReason } from './delivery';
import type { ClientContext } from './meshClientContext';
import type { PositionEvent, HeardEvent, AckEvent } from './meshClientTypes';
import type { NodeDb } from './nodeDb';
import type { SendQueue } from './sendQueue';
import type { TracerouteTracker } from './tracerouteTracker';

export interface ReceiverDeps extends Pick<ClientContext, 'now' | 'log' | 'emit'> {
  /** Packet de-duplication window. */
  readonly dedupTtlMs: number;
  readonly db: Pick<NodeDb, 'nodes' | 'myNodeNum' | 'updateNode' | 'originOf' | 'positionHeard'>;
  /** Matches Routing replies to what we sent. */
  readonly replies: Pick<SendQueue, 'acked' | 'failed'>;
  readonly traceroutes: Pick<TracerouteTracker, 'answer'>;
}

export class Receiver {
  private readonly deps: ReceiverDeps;
  private readonly packetDedup: DedupCache;
  private readonly appDedup: DedupCache;

  constructor(deps: ReceiverDeps) {
    this.deps = deps;
    const { now, dedupTtlMs: ttlMs } = deps;
    this.packetDedup = new DedupCache({ ttlMs, maxEntries: 2000, now });
    this.appDedup = new DedupCache({
      ttlMs: Math.max(ttlMs, 6 * 3600_000),
      maxEntries: 2000,
      now,
    });
  }

  /** Our own app message: it must not come back to us as "new" via a relay. */
  noteSent(message: AppMessage): void {
    this.appDedup.checkAndAdd(appMessageKey(message));
  }

  handlePacket(p: Mesh.MeshPacket): void {
    if (p.payloadVariant.case !== 'decoded') return; // Not for a channel we have.
    if (p.id !== 0 && !this.packetDedup.checkAndAdd(packetKey(p.from, p.id))) {
      this.deps.log('rx.duplicate', { from: p.from, id: p.id });
      return;
    }
    const data = p.payloadVariant.value;
    const meta = rxMetaOf(p);
    this.deps.log('rx.packet', {
      from: p.from,
      id: p.id,
      portnum: data.portnum,
      size: data.payload.length,
      pki: p.pkiEncrypted,
    });
    if (p.from !== this.deps.db.myNodeNum && p.from !== 0) {
      this.noteHeard(p, meta, data.portnum);
      this.deps.emit('heard', { ...meta, portnum: data.portnum });
    }
    this.handlePort(p, data, meta);
  }

  /** A live packet from another node: when and how well we heard it, on its node record. */
  private noteHeard(p: Mesh.MeshPacket, meta: RxMeta, portnum: Portnums.PortNum): void {
    const n = this.deps.db.nodes.get(p.from);
    if (!n && portnum === Portnums.PortNum.ROUTING_APP) return;
    const rec = n ?? { num: p.from };
    // A radio with no GPS and no time from a phone stamps rx_time 0: we heard it now.
    rec.lastHeard = meta.rxTime || Math.floor(this.deps.now() / 1000);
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
    this.deps.db.nodes.set(p.from, rec);
  }

  private handlePort(p: Mesh.MeshPacket, data: Mesh.Data, meta: RxMeta): void {
    switch (data.portnum as number) {
      case PORT.routing:
        return this.handleRouting(p, data);
      case PORT.text:
        return this.deps.emit('text', {
          ...meta,
          text: decodeUtf8(data.payload),
          isDirect: p.to !== BROADCAST_ADDR && p.to === this.deps.db.myNodeNum,
        });
      case PORT.position:
        return this.handlePosition(p, data, meta);
      case PORT.telemetry:
        return this.handleTelemetry(p, data);
      case PORT.nodeInfo:
        return this.handleNodeInfo(p, data);
      case PORT.traceroute:
        return this.deps.traceroutes.answer(p, data);
      case HUNTCLUB_PORT:
        return this.handleAppPacket(p, data, meta);
      default:
        return;
    }
  }

  private handlePosition(p: Mesh.MeshPacket, data: Mesh.Data, meta: RxMeta): void {
    const position = safeDecode(Mesh.PositionSchema, data.payload);
    if (!position) return;
    this.deps.db.updateNode(p.from, (n) => {
      n.position = position;
      // An old fix sent or relayed late is dated by its own time, never as heard just now.
      n.positionAt = positionTakenAt(position.time * SECOND_MS, this.deps.now());
    });
    // Heard live: kept again (the map decides whether to draw it).
    this.deps.db.positionHeard(p.from);
    const ev: PositionEvent = { ...meta, position };
    if (position.latitudeI !== undefined && position.longitudeI !== undefined) {
      ev.lat = position.latitudeI / 1e7;
      ev.lon = position.longitudeI / 1e7;
    }
    this.deps.emit('position', ev);
  }

  private handleTelemetry(p: Mesh.MeshPacket, data: Mesh.Data): void {
    const metrics = decodeDeviceMetrics(data.payload);
    if (!metrics) return;
    const num = this.deps.db.originOf(p);
    if (!num) return;
    this.deps.db.updateNode(num, (n) => {
      n.deviceMetrics = metrics;
      n.deviceMetricsAt = this.deps.now();
    });
  }

  private handleNodeInfo(p: Mesh.MeshPacket, data: Mesh.Data): void {
    const user = safeDecode(Mesh.UserSchema, data.payload);
    if (!user) return;
    this.deps.db.updateNode(p.from, (n) => {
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
      this.deps.log('rx.appMessageInvalid', { from: p.from, id: p.id, size: data.payload.length });
      return;
    }
    // A message speaks only for the node that sent it (firmware sets `from` on what a phone
    // sends): never a CheckOut or HelpEnded for someone else. No message type is sent for
    // another node; one about another hunter names them in `subject`.
    if (message.sender !== this.deps.db.originOf(p)) {
      this.deps.log('rx.appMessageSenderMismatch', { from: p.from, id: p.id });
      return;
    }
    const first = this.appDedup.checkAndAdd(appMessageKey(message));
    this.deps.emit(first ? 'appMessage' : 'appMessageRepeat', { ...meta, message });
  }

  private handleRouting(p: Mesh.MeshPacket, data: Mesh.Data): void {
    if (!data.requestId) return;
    const routing = safeDecode(Mesh.RoutingSchema, data.payload);
    if (!routing || routing.variant.case !== 'errorReason') return;
    const code = routing.variant.value;
    const own = p.from === this.deps.db.myNodeNum;
    if (code === Mesh.Routing_Error.NONE) {
      const ack: AckEvent = { packetId: data.requestId, by: p.from, implicit: own };
      this.deps.log('rx.ack', { id: data.requestId, implicit: ack.implicit });
      this.deps.replies.acked(data.requestId, ack.by, ack.implicit);
      this.deps.emit('ack', ack);
    } else {
      const reason = routingReason(code);
      const problem = routingProblem(code, own);
      this.deps.log('rx.nak', { id: data.requestId, code });
      this.deps.replies.failed(data.requestId, { status: 'failed', code, reason, problem });
      this.deps.emit('nak', { packetId: data.requestId, code, reason, problem, by: p.from });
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
