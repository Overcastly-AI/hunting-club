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
 * It composes collaborators that each own their state: the node DB (nodeDb.ts), the link and
 * handshake (link.ts), the send queue (sendQueue.ts), settings transactions
 * (settingsTransaction.ts), radio settings (radioSettings.ts), receiving (receiver.ts) and
 * traceroutes (tracerouteTracker.ts).
 *
 * Never logs message bodies or channel keys: the optional logger only gets
 * ids, port numbers, sizes and states.
 */
import { BROADCAST_ADDR, disconnectMessage } from './codec/radio';
import type { AppMessage } from './codec/appPort';
import { Emitter } from './emitter';
import { defaultRandom, type RandomSource } from './random';
import { defaultTimers } from './runtime';
import type { Transport, Unsubscribe } from './transport';
import type {
  AdminMessage,
  CurrentRadioConfig,
  ProvisioningPlan,
  ProvisioningWrite,
} from './provisioning';
import type { Owner } from './owner';
import type { ClientContext } from './meshClientContext';
import type { NodeDb } from './nodeDb';
import { composeClient, type ClientParts } from './meshClientParts';
import type { AdminInit, PlanSource } from './radioSettings';
import { newOutgoing, type SendPacketInit } from './outgoing';
import { appMessagePacket, nodeInfoPacket, positionPacket, textPacket } from './clientPackets';
import {
  NODE_INFO_REQUEST_INTERVAL_MS,
  type ClientState,
  type MeshClientEvents,
  type MeshClientOptions,
  type PhonePosition,
  type SendHandle,
  type SendOptions,
  type SettingsResult,
  type TracerouteResult,
} from './meshClientTypes';

export * from './meshClientTypes';

export class MeshClient extends Emitter<MeshClientEvents> {
  readonly nodes: NodeDb['nodes'];
  readonly channels: NodeDb['channels'];
  /** Config sections by name (device, position, lora, ...). */
  readonly config: NodeDb['config'];
  readonly moduleConfig: NodeDb['moduleConfig'];

  private readonly transport: Transport;
  private readonly random: RandomSource;
  private readonly context: ClientContext;
  private readonly parts: ClientParts;
  private subscriptions: Unsubscribe[] = [];
  private readonly nodeInfoRequestedAt = new Map<number, number>();

  constructor(opts: MeshClientOptions) {
    super();
    this.transport = opts.transport;
    this.random = opts.random ?? defaultRandom;
    this.context = {
      timers: opts.timers ?? defaultTimers,
      now: opts.now ?? (() => Date.now()),
      log: opts.log ?? (() => {}),
      emit: (event, payload) => this.emit(event, payload),
    };
    this.parts = composeClient(opts, {
      context: this.context,
      transport: this.transport,
      random: this.random,
      send: (init) => this.sendPacket(init),
    });
    ({ nodes: this.nodes, channels: this.channels } = this.parts.db);
    ({ config: this.config, moduleConfig: this.moduleConfig } = this.parts.db);
    const { link } = this.parts;
    this.subscriptions.push(
      this.transport.onStatus((s) => link.handleStatus(s)),
      this.transport.onFromRadio((b) => link.handleFromRadio(b)),
    );
  }

  get state(): ClientState {
    return this.parts.link.state;
  }

  /** Our radio's node number (0 until my_info arrives). */
  get myNodeNum(): number {
    return this.parts.db.myNodeNum;
  }

  get firmwareVersion(): string | undefined {
    return this.parts.db.firmwareVersion;
  }

  get isReady(): boolean {
    return this.parts.link.state === 'ready';
  }

  /** Resolves when the client is ready (immediately if it already is). */
  waitUntilReady(): Promise<void> {
    if (this.isReady) return Promise.resolve();
    return new Promise((resolve) => {
      this.once('ready', () => resolve());
    });
  }

  /** Packets waiting to be written to the radio. */
  get pendingCount(): number {
    return this.parts.queue.pendingCount;
  }

  /** Resolves once the radio has taken the last settings commit (SettingsTransaction.settled). */
  settled(): Promise<void> {
    return this.parts.settingsTxn.settled();
  }

  /** Takes back a packet not yet handed to the link (SendQueue.withdraw). */
  withdraw(packetId: number): boolean {
    return this.parts.queue.withdraw(packetId);
  }

  async connect(): Promise<void> {
    this.parts.link.connecting();
    await this.transport.connect();
  }

  /** Sends a clean disconnect to the radio, closes the link and cancels everything pending. */
  async close(): Promise<void> {
    if (this.parts.link.isUp) {
      try {
        await this.transport.write(disconnectMessage());
      } catch {
        // Link already gone.
      }
    }
    this.parts.queue.cancelAll();
    this.parts.traceroutes.cancel();
    // Settings changes waiting for the radio give up (applySettings sees it closed).
    this.parts.settings.close();
    this.parts.settingsTxn.close();
    await this.transport.disconnect();
    this.parts.link.closed();
    for (const off of this.subscriptions) off();
    this.subscriptions = [];
  }

  // ---- Sending ----

  /** Low-level send. A random packet id is chosen unless one is given. */
  sendPacket(init: SendPacketInit): SendHandle {
    const { item, handle } = newOutgoing(init, {
      random: this.random,
      myNodeNum: this.parts.db.myNodeNum,
      hopLimit: this.parts.db.config.lora?.hopLimit,
    });
    this.parts.queue.add(item, init.payload.length);
    return handle;
  }

  sendText(text: string, opts: SendOptions = {}): SendHandle {
    return this.sendPacket(textPacket(text, opts));
  }

  /** Encodes and sends an app-port message. Spec: app messages request an ack. */
  sendAppMessage(message: AppMessage, opts: SendOptions = {}): SendHandle {
    const packet = appMessagePacket(message, opts);
    // Our own message must not come back to us as "new" via a relay.
    this.parts.receiver.noteSent(message);
    return this.sendPacket(packet);
  }

  /**
   * Shares the phone's GPS fix the way stock Meshtastic apps do: a POSITION_APP broadcast on
   * `channel`. Our radio takes it as its own position (firmware PositionModule, unless it has a
   * fixed position) and the mesh hears it at once. Never log the coordinates.
   */
  sendPosition(position: PhonePosition, opts: { channel?: number } = {}): SendHandle {
    return this.sendPacket(positionPacket(position, opts.channel));
  }

  /**
   * Broadcasts our radio's node info on a channel. With `wantResponse`,
   * every node that hears it answers with its own node info (stock firmware
   * behaviour): a quick way to learn who is on a channel. Costs one reply
   * per node, so use it once when joining, not periodically.
   */
  sendNodeInfo(opts: { channel?: number; wantResponse?: boolean; to?: number } = {}): SendHandle {
    const user = this.nodes.get(this.myNodeNum)?.user;
    if (!user) throw new Error('Our node info is not known yet (handshake not complete)');
    return this.sendPacket(nodeInfoPacket(user, opts));
  }

  /** Forgets the last position heard from `node`, a hunter now sharing zone only (nodeDb.ts). */
  forgetPosition(node: number): void {
    this.parts.db.forgetPosition(node);
  }

  /** True when our radio knows `node`'s public key, so it can send it a direct message. */
  hasPublicKey(node: number): boolean {
    return this.parts.db.hasPublicKey(node);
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
    if (!this.canAddress(to)) return;
    const last = this.nodeInfoRequestedAt.get(to);
    const t = this.context.now();
    if (last !== undefined && t - last < NODE_INFO_REQUEST_INTERVAL_MS) return;
    this.nodeInfoRequestedAt.set(to, t);
    this.context.log('tx.nodeInfoRequest', { to });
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
    if (!this.canAddress(to)) return Promise.resolve({ status: 'notSent' });
    return this.parts.traceroutes.run(to, this.nodes.get(to)?.channel ?? 0);
  }

  /** Keeps the BLE link alive. Bypasses the send queue. */
  heartbeat(): Promise<void> {
    return this.parts.link.heartbeat();
  }

  /** Sends an AdminMessage, by default to our own radio. */
  sendAdmin(admin: AdminInit, opts: { to?: number } = {}): SendHandle {
    return this.parts.settings.sendAdmin(admin, opts.to);
  }

  /** Sends AdminMessages to our own radio, a begin...commit run as one transaction. */
  sendAdminMessages(msgs: readonly AdminMessage[]): SendHandle[] {
    return this.parts.settings.sendAdminMessages(msgs);
  }

  /** What our radio holds now, for a read-modify-write (provisioning.ts). */
  get currentRadioConfig(): CurrentRadioConfig {
    return this.parts.db.currentRadioConfig;
  }

  /** Changes our radio's settings, one change at a time, read-modify-write. */
  applySettings(build: (current: CurrentRadioConfig) => AdminMessage[]): Promise<SettingsResult> {
    return this.parts.settings.applySettings(build);
  }

  /** Writes our name and initials to our radio and our own node record (owner.ts). */
  setOwner(owner: Owner): Promise<SettingsResult> {
    return this.parts.settings.setOwner(owner);
  }

  /** Brings our radio to a provisioning plan's profile (given a function: built at its turn). */
  provision(plan: PlanSource): Promise<SettingsResult> {
    return this.parts.settings.provision(plan);
  }

  /** What provision would write to our radio now for the plan (provisioning.ts). */
  planWrite(plan: ProvisioningPlan): ProvisioningWrite {
    return this.parts.settings.planWrite(plan);
  }

  /** True when our radio already carries the plan's profile (provision would write nothing). */
  matchesPlan(plan: ProvisioningPlan): boolean {
    return this.planWrite(plan) === 'none';
  }

  /** Another node we may address now: the client is ready, and it is not us or everyone. */
  private canAddress(to: number): boolean {
    return this.isReady && to !== this.myNodeNum && to !== BROADCAST_ADDR && to !== 0;
  }
}
