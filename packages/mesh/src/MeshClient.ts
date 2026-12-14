/**
 * MeshClient: talks to one Meshtastic radio through a Transport.
 *
 * - Runs the want_config_id handshake with a random nonce on every
 *   `connected` status (the radio forgets the phone on each disconnect).
 * - Keeps the radio's node DB, channels and config from the config dump.
 * - Sends through a queue that respects the radio's TX queue (QueueStatus,
 *   RADIO_TX_QUEUE_SIZE slots) and paces writes (~200 ms apart).
 * - Matches Routing acks/naks to sent packets by request_id. A direct message settles on the
 *   destination's own ack (a relay's implicit ack only proves a neighbour heard it), and every
 *   failure says why (delivery.ts).
 * - Drops duplicate packets by (from, packet id), and duplicate app-port
 *   messages by (sender, message id).
 *
 * Never logs message bodies or channel keys: the optional logger only gets
 * ids, port numbers, sizes and states.
 */
import { create, toBinary } from '@bufbuild/protobuf';
import { Mesh, Portnums } from './protobufs';
import { BROADCAST_ADDR, PUBLIC_KEY_BYTES, disconnectMessage, heartbeat } from './codec/radio';
import { HUNTCLUB_PORT, appMessageKey, encodeAppMessage, type AppMessage } from './codec/appPort';
import { encodeTracerouteRequest } from './codec/traceroute';
import { randomUint32 } from './random';
import { encodeUtf8 } from './runtime';
import type { Unsubscribe } from './transport';
import { MeshRadioSettings } from './meshRadioSettings';
import {
  NODE_INFO_REQUEST_INTERVAL_MS,
  TRACEROUTE_INTERVAL_MS,
  TRACEROUTE_TIMEOUT_MS,
  type TracerouteResult,
  type PhonePosition,
  type SendHandle,
  type SendOptions,
  type MeshClientOptions,
} from './meshClientTypes';

export * from './meshClientTypes';

export class MeshClient extends MeshRadioSettings {
  private subscriptions: Unsubscribe[] = [];
  private readonly nodeInfoRequestedAt = new Map<number, number>();

  constructor(opts: MeshClientOptions) {
    super(opts);
    this.subscriptions.push(
      this.transport.onStatus((s) => this.handleStatus(s)),
      this.transport.onFromRadio((b) => this.handleFromRadio(b)),
    );
  }

  async connect(): Promise<void> {
    if (!this.linkUp) this.setState('connecting');
    await this.transport.connect();
  }

  /** Sends a clean disconnect to the radio, closes the link and cancels everything pending. */
  async close(): Promise<void> {
    if (this.linkUp) {
      try {
        await this.transport.write(disconnectMessage());
      } catch {
        // Link already gone.
      }
    }
    this.cancelAll();
    this.pendingTraceroute?.resolve({ status: 'notSent' });
    this.closed = true;
    if (this.rebootTimer !== undefined) this.timers.clearTimeout(this.rebootTimer);
    this.rebootTimer = undefined;
    // Settings changes waiting for the radio give up (applySettings sees `closed`).
    for (const w of this.settleWaiters.splice(0)) w();
    await this.transport.disconnect();
    this.linkUp = false;
    this.clearHandshakeTimer();
    this.setState('disconnected');
    for (const off of this.subscriptions) off();
    this.subscriptions = [];
  }

  // ---- Sending ----

  sendText(text: string, opts: SendOptions = {}): SendHandle {
    return this.sendPacket({
      ...opts,
      portnum: Portnums.PortNum.TEXT_MESSAGE_APP,
      payload: encodeUtf8(text),
      wantAck: opts.wantAck ?? true,
    });
  }

  /** Encodes and sends an app-port message. Spec: app messages request an ack. */
  sendAppMessage(message: AppMessage, opts: SendOptions = {}): SendHandle {
    const payload = encodeAppMessage(message);
    // Our own message must not come back to us as "new" via a relay.
    this.appDedup.checkAndAdd(appMessageKey(message));
    return this.sendPacket({
      ...opts,
      portnum: HUNTCLUB_PORT,
      payload,
      wantAck: opts.wantAck ?? true,
    });
  }

  /**
   * Shares the phone's GPS fix the way stock Meshtastic apps do: a POSITION_APP broadcast on
   * `channel`. Our radio takes it as its own position (firmware PositionModule, unless it has a
   * fixed position) and the mesh hears it at once. Never log the coordinates.
   */
  sendPosition(position: PhonePosition, opts: { channel?: number } = {}): SendHandle {
    const p = create(Mesh.PositionSchema, {
      latitudeI: Math.round(position.lat * 1e7),
      longitudeI: Math.round(position.lon * 1e7),
      time: Math.floor(position.time / 1000),
      locationSource: Mesh.Position_LocSource.LOC_EXTERNAL,
      ...(position.altitude !== undefined ? { altitude: Math.round(position.altitude) } : {}),
    });
    return this.sendPacket({
      portnum: Portnums.PortNum.POSITION_APP,
      payload: toBinary(Mesh.PositionSchema, p),
      channel: opts.channel ?? 0,
      wantAck: false,
    });
  }

  /**
   * Broadcasts our radio's node info on a channel. With `wantResponse`,
   * every node that hears it answers with its own node info (stock firmware
   * behaviour): a quick way to learn who is on a channel. Costs one reply
   * per node, so use it once when joining, not periodically.
   */
  sendNodeInfo(opts: { channel?: number; wantResponse?: boolean; to?: number } = {}): SendHandle {
    const user = this.nodes.get(this._myNodeNum)?.user;
    if (!user) throw new Error('Our node info is not known yet (handshake not complete)');
    return this.sendPacket({
      portnum: Portnums.PortNum.NODEINFO_APP,
      payload: toBinary(Mesh.UserSchema, user),
      channel: opts.channel ?? 0,
      wantResponse: opts.wantResponse ?? false,
      ...(opts.to !== undefined ? { to: opts.to } : {}),
    });
  }

  /**
   * Forgets the last position heard from `node` (the phone keeps only last-known positions): a
   * hunter who now shares zone only (docs/SPEC.md "Zone-only messages", receivers). A position
   * heard later is kept again; the map decides whether to draw it. The radio's node list, handed
   * over again after a reconnect, never brings back one from before (nodeListPositionKept). Our
   * own node is never touched.
   */
  forgetPosition(node: number): void {
    if (node === this._myNodeNum) return;
    this.positionForgottenAt.set(node, this.now());
    const n = this.nodes.get(node);
    if (!n || (!n.position && n.positionAt === undefined)) return;
    this.updateNode(node, (record) => {
      delete record.position;
      delete record.positionAt;
    });
  }

  /** True when our radio knows `node`'s public key, so it can send it a direct message. */
  hasPublicKey(node: number): boolean {
    return this.nodes.get(node >>> 0)?.user?.publicKey.length === PUBLIC_KEY_BYTES;
  }

  /**
   * Swaps node info (and so public keys) with one node: sends ours straight to it and asks for
   * its own back (stock firmware answers a NodeInfo with want_response). Firmware 2.5+ refuses
   * a direct message to a node whose public key it lacks; this is how it learns it. Channel 0
   * lets the radio pick the channel it last heard that node on. At most once per node every
   * NODE_INFO_REQUEST_INTERVAL_MS; undefined when skipped (too soon, or not ready).
   */
  requestNodeInfo(node: number): SendHandle | undefined {
    const to = node >>> 0;
    if (!this.isReady || to === this._myNodeNum || to === BROADCAST_ADDR || to === 0) return;
    const last = this.nodeInfoRequestedAt.get(to);
    const t = this.now();
    if (last !== undefined && t - last < NODE_INFO_REQUEST_INTERVAL_MS) return;
    this.nodeInfoRequestedAt.set(to, t);
    this.log('tx.nodeInfoRequest', { to });
    return this.sendNodeInfo({ to, wantResponse: true });
  }

  /**
   * Check signal: a stock traceroute (TRACEROUTE_APP with want_response) to one node, on the
   * channel we last heard it on (firmware never public-key encrypts a traceroute, so the channel
   * key carries it). Every relay on the way adds itself and the SNR it heard, both ways, so the
   * answer measures the whole path, not only the last hop. One at a time, and at most one every
   * TRACEROUTE_INTERVAL_MS, to save airtime; never rejects.
   */
  traceroute(node: number): Promise<TracerouteResult> {
    const to = node >>> 0;
    if (!this.isReady || to === this._myNodeNum || to === BROADCAST_ADDR || to === 0) {
      return Promise.resolve({ status: 'notSent' });
    }
    const t = this.now();
    const retryInMs = Math.max(
      this.lastTracerouteAt + TRACEROUTE_INTERVAL_MS - t,
      this.pendingTraceroute ? this.pendingTraceroute.deadline - t : 0,
    );
    if (retryInMs > 0) return Promise.resolve({ status: 'tooSoon', retryInMs });
    this.lastTracerouteAt = t;
    this.log('tx.traceroute', { to });
    const handle = this.sendPacket({
      portnum: Portnums.PortNum.TRACEROUTE_APP,
      payload: encodeTracerouteRequest(),
      to,
      channel: this.nodes.get(to)?.channel ?? 0,
      wantAck: false,
      wantResponse: true,
    });
    return new Promise<TracerouteResult>((resolve) => {
      const settle = (r: TracerouteResult) => {
        if (this.pendingTraceroute?.id !== handle.id) return;
        this.timers.clearTimeout(this.pendingTraceroute.timer);
        this.pendingTraceroute = undefined;
        resolve(r);
      };
      this.pendingTraceroute = {
        id: handle.id,
        to,
        deadline: t + TRACEROUTE_TIMEOUT_MS,
        timer: this.timers.setTimeout(() => settle({ status: 'noAnswer' }), TRACEROUTE_TIMEOUT_MS),
        resolve: settle,
      };
      void handle.result.then((r) => {
        if (r.status !== 'sent' && r.status !== 'acked') settle({ status: 'notSent' });
      });
    });
  }

  /** Keeps the BLE link alive. Bypasses the send queue. */
  async heartbeat(): Promise<void> {
    if (!this.linkUp) return;
    await this.transport.write(heartbeat(randomUint32(this.random)));
  }
}
