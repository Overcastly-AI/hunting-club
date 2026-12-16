/**
 * The ground floor of MeshClient (MeshClient.ts): its options, its link and handshake state, and
 * what the radio told us (node DB, channels, config), with the de-duplication caches. The layers
 * above add the send queue (meshSendQueue.ts), the link and handshake (meshLink.ts), receiving
 * (meshReceiver.ts), settings (meshRadioSettings.ts) and the public API.
 */
import { Channel, Config, Mesh } from './protobufs';
import { isRemoteDirect } from './codec/radio';
import { DedupCache } from './dedup';
import { Emitter } from './emitter';
import { defaultRandom, type RandomSource } from './random';
import { defaultTimers, type Backoff, type TimerHandle, type Timers } from './runtime';
import type { Transport } from './transport';
import { FIRMWARE_TEXT_RATE_LIMIT_MS } from './firmware';
import {
  TEXT_SPACING_MARGIN_MS,
  WRITE_RETRY,
  type ClientState,
  type NodeRecord,
  type MeshClientEvents,
  type DeliveryResult,
  type MeshLogger,
  type MeshClientOptions,
} from './meshClientTypes';

/** A packet in the send queue, or written and waiting for the radio's answer. */
export interface Outgoing {
  id: number;
  /** Destination node (BROADCAST_ADDR for a broadcast). */
  to: number;
  bytes: Uint8Array;
  /** Wait for a Routing reply (ack/nak) before settling. */
  wantAck: boolean;
  portnum: number;
  resolve: (r: DeliveryResult) => void;
  /** Settles SendHandle.written (only its first call counts). */
  markWritten: (written: boolean) => void;
  timer?: TimerHandle;
  /** One begin...commit settings transaction to our radio: its packets go together or not at all. */
  txn?: number;
  /** begin_edit_settings or commit_edit_settings of `txn`. */
  edit?: 'begin' | 'commit';
}

export abstract class MeshClientCore extends Emitter<MeshClientEvents> {
  protected readonly transport: Transport;
  protected readonly random: RandomSource;
  protected readonly timers: Timers;
  protected readonly now: () => number;
  protected readonly pacingMs: number;
  protected readonly textSpacingMs: number;
  protected readonly ackTimeoutMs: number;
  protected readonly queueStatusTimeoutMs: number;
  protected readonly queueFullProbeMs: number;
  protected readonly handshakeTimeoutMs: number;
  protected readonly writeRetry: Backoff;
  protected readonly log: MeshLogger;

  protected _state: ClientState = 'disconnected';
  protected linkUp = false;

  protected _myNodeNum = 0;
  protected _firmwareVersion: string | undefined;
  readonly nodes = new Map<number, NodeRecord>();
  readonly channels = new Map<number, Channel.Channel>();
  /** Config sections by name (device, position, lora, ...). */
  readonly config: Partial<{
    [K in NonNullable<Config.Config['payloadVariant']['case']>]: Extract<
      Config.Config['payloadVariant'],
      { case: K }
    >['value'];
  }> = {};
  readonly moduleConfig: Partial<Record<string, unknown>> = {};

  protected readonly packetDedup: DedupCache;
  protected readonly appDedup: DedupCache;
  /** Our radio's owner as its last config dump gave it (our node record may run ahead). */
  protected radioUser: Mesh.User | undefined;

  constructor(opts: MeshClientOptions) {
    super();
    this.transport = opts.transport;
    this.random = opts.random ?? defaultRandom;
    this.timers = opts.timers ?? defaultTimers;
    this.now = opts.now ?? (() => Date.now());
    this.pacingMs = opts.pacingMs ?? 200;
    this.textSpacingMs = opts.textSpacingMs ?? FIRMWARE_TEXT_RATE_LIMIT_MS + TEXT_SPACING_MARGIN_MS;
    this.ackTimeoutMs = opts.ackTimeoutMs ?? 120_000;
    this.queueStatusTimeoutMs = opts.queueStatusTimeoutMs ?? 5_000;
    this.queueFullProbeMs = opts.queueFullProbeMs ?? 30_000;
    this.handshakeTimeoutMs = opts.handshakeTimeoutMs ?? 30_000;
    this.writeRetry = { ...WRITE_RETRY, ...opts.writeRetry };
    this.log = opts.log ?? (() => {});
    const ttlMs = opts.dedupTtlMs ?? 30 * 60_000;
    this.packetDedup = new DedupCache({ ttlMs, maxEntries: 2000, now: this.now });
    this.appDedup = new DedupCache({
      ttlMs: Math.max(ttlMs, 6 * 3600_000),
      maxEntries: 2000,
      now: this.now,
    });
  }

  get state(): ClientState {
    return this._state;
  }

  /** Our radio's node number (0 until my_info arrives). */
  get myNodeNum(): number {
    return this._myNodeNum;
  }

  get firmwareVersion(): string | undefined {
    return this._firmwareVersion;
  }

  get isReady(): boolean {
    return this._state === 'ready';
  }

  /** Resolves when the client is ready (immediately if it already is). */
  waitUntilReady(): Promise<void> {
    if (this.isReady) return Promise.resolve();
    return new Promise((resolve) => {
      this.once('ready', () => resolve());
    });
  }

  protected setState(s: ClientState): void {
    if (this._state === s) return;
    this._state = s;
    this.emit('state', s);
  }

  protected updateNode(num: number, apply: (n: NodeRecord) => void): NodeRecord {
    const n = this.nodes.get(num) ?? { num };
    apply(n);
    this.nodes.set(num, n);
    this.emit('nodeinfo', { node: n });
    return n;
  }

  /** The node a packet came from: our own radio's packets for the phone may say from = 0. */
  protected originOf(p: Mesh.MeshPacket): number {
    return p.from === 0 ? this._myNodeNum : p.from;
  }

  /** A packet for one other node (not a broadcast, not our own radio). */
  protected isRemoteDirect(item: Outgoing): boolean {
    return isRemoteDirect(item.to, this._myNodeNum);
  }
}
