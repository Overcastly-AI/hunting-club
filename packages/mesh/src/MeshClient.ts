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
import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { Admin, Channel, Config, Mesh, Portnums } from './protobufs';
import { PORT } from './codec/ports';
import {
  BROADCAST_ADDR,
  PUBLIC_KEY_BYTES,
  RADIO_TX_QUEUE_SIZE,
  SPECIAL_CONFIG_NONCES,
  decodeFromRadio,
  disconnectMessage,
  encodeAdmin,
  encodeToRadio,
  heartbeat,
  wantConfig,
  buildDataPacket,
  isRemoteDirect,
  usableHopLimit,
  type DataPacketInit,
} from './codec/radio';
import {
  HUNTCLUB_PORT,
  appMessageKey,
  encodeAppMessage,
  tryDecodeAppMessage,
  type AppMessage,
} from './codec/appPort';
import { decodeDeviceMetrics, type DeviceMetrics } from './codec/telemetry';
import { decodeRouteReport, encodeTracerouteRequest, type RouteReport } from './codec/traceroute';
import { DedupCache, packetKey } from './dedup';
import { Emitter } from './emitter';
import { defaultRandom, randomUint32, type RandomSource } from './random';
import {
  backoffDelay,
  decodeUtf8,
  defaultTimers,
  encodeUtf8,
  type Backoff,
  type TimerHandle,
  type Timers,
} from './runtime';
import type { LinkStatus, Transport, Unsubscribe } from './transport';
import {
  buildProvisioningMessages,
  provisioningWrite,
  type AdminMessage,
  type CurrentRadioConfig,
  type ProvisioningPlan,
  type ProvisioningWrite,
} from './provisioning';
import { ownerMessages, type Owner } from './owner';
import { FIRMWARE_REBOOT_DELAY_MS, FIRMWARE_TEXT_RATE_LIMIT_MS } from './firmware';
import { queueRejection, routingProblem, routingReason, type SendProblem } from './delivery';

export type ClientState = 'disconnected' | 'connecting' | 'configuring' | 'ready';

/** Added to the firmware's text rate limit, so link delays can't bring two texts too close. */
export const TEXT_SPACING_MARGIN_MS = 250;

/**
 * A write the radio link failed while it stayed up (a GATT error such as Android's 133): the queue
 * tries it again after this backoff, so nothing waits for other traffic to come along. The
 * transport drops a link whose writes keep failing (BleTransport), which reconnects it.
 */
export const WRITE_RETRY: Backoff = { initialMs: 1_000, factor: 2, maxMs: 30_000 };

/** At most one NodeInfo request per node this often (requestNodeInfo): airtime is shared. */
export const NODE_INFO_REQUEST_INTERVAL_MS = 5 * 60_000;

/**
 * At most one traceroute (Check signal) from this phone this often, whoever it is to: each one
 * costs a packet out and back through every relay, and airtime is shared by everyone in range.
 */
export const TRACEROUTE_INTERVAL_MS = 30_000;

/**
 * Give up on a traceroute answer after this long. Three relays each way on LongFast take a few
 * seconds per hop, plus the radios' own queueing.
 */
export const TRACEROUTE_TIMEOUT_MS = 60_000;

/**
 * FromRadio parts a config dump is made of (firmware PhoneAPI::getFromRadio, STATE_SEND_*): each
 * one heard while configuring shows the dump is still coming.
 */
const CONFIG_DUMP_PARTS: ReadonlySet<string> = new Set([
  'myInfo',
  'nodeInfo',
  'metadata',
  'channel',
  'config',
  'moduleConfig',
  'fileInfo',
  'deviceuiConfig',
]);

/** How a traceroute (MeshClient.traceroute) went. */
export type TracerouteResult =
  | { status: 'answered'; report: RouteReport }
  /** Another check went out less than TRACEROUTE_INTERVAL_MS ago (or is still waiting). */
  | { status: 'tooSoon'; retryInMs: number }
  /** The person's radio did not answer within TRACEROUTE_TIMEOUT_MS. */
  | { status: 'noAnswer' }
  /** Our radio did not take the request, or the link is not ready. */
  | { status: 'notSent' };

/**
 * After a commit_edit_settings the radio reboots (FIRMWARE_REBOOT_DELAY_MS) and its BLE link
 * drops. Nothing more is written until the link has come back with a fresh config dump, or this
 * long has passed without a drop (firmware that did not need to reboot).
 */
export const REBOOT_SETTLE_MS = FIRMWARE_REBOOT_DELAY_MS + 5_000;

/** A position from the phone's own GPS, for our radio and the mesh (MeshClient.sendPosition). */
/** How a settings change went (MeshClient.applySettings). */
export interface SettingsResult {
  /** AdminMessages sent (0: the radio already matched). */
  written: number;
  /** The first part the radio did not take, if any. */
  failed?: DeliveryResult;
}

export interface PhonePosition {
  lat: number;
  lon: number;
  /** Metres above sea level, when the phone has it. */
  altitude?: number;
  /** When the phone took the fix (ms since the epoch). */
  time: number;
}

export interface NodeRecord {
  num: number;
  user?: Mesh.User;
  position?: Mesh.Position;
  /** Latest battery, voltage and airtime: from the config dump, then each TELEMETRY_APP packet. */
  deviceMetrics?: DeviceMetrics;
  /**
   * When `deviceMetrics` was last refreshed, phone clock in ms. Our own
   * node's metrics in the config dump count as current; another node's are
   * dated by its last-heard time.
   */
  deviceMetricsAt?: number;
  /** Unix seconds, from the radio or the last packet heard (the phone's clock when the radio has no time). */
  lastHeard?: number;
  /**
   * When this phone last received the node's position, phone clock in ms. The map dates a
   * position by this: a radio with no GPS or clock sends positions with no time, and another
   * radio's clock can be off.
   */
  positionAt?: number;
  /**
   * dB and dBm of the last packet heard from the node, as our radio measured it (rssi only from
   * live packets; the node DB has no RSSI). For a relayed packet both are the last relay's, not
   * the node's: read them with `hopsAway` (signal.ts).
   */
  snr?: number;
  rssi?: number;
  hopsAway?: number;
  /**
   * The channel index on our radio we last heard the node on (not counting public-key direct
   * messages, which arrive as channel 0 whatever the sender's channel).
   */
  channel?: number;
}

interface RxMeta {
  packetId: number;
  from: number;
  to: number;
  /** Channel index on our radio. */
  channel: number;
  /** Unix seconds the radio received it (0 if unknown). */
  rxTime: number;
  rxSnr: number;
  /** dBm; absent when the packet did not come over our radio's LoRa receiver. */
  rxRssi?: number;
  hopsAway?: number;
  /**
   * A direct message the radio decrypted with the sender's public key (firmware 2.5+). Its
   * `channel` is then 0 whatever channel the sender used: it says nothing about which group the
   * sender is in.
   */
  pkiEncrypted?: true;
}

export interface TextEvent extends RxMeta {
  text: string;
  /** True when sent to our node rather than broadcast. */
  isDirect: boolean;
}

export interface PositionEvent extends RxMeta {
  position: Mesh.Position;
  /** Degrees, when the position has coordinates. */
  lat?: number;
  lon?: number;
}

export interface NodeInfoEvent {
  node: NodeRecord;
}

export interface HeardEvent extends RxMeta {
  portnum: number;
}

export interface AppMessageEvent extends RxMeta {
  message: AppMessage;
}

export interface AckEvent {
  /** Id of our packet that was acknowledged. */
  packetId: number;
  /** Who acked. Our own node = implicit ack (a neighbour was heard relaying a broadcast). */
  by: number;
  implicit: boolean;
}

export interface NakEvent {
  packetId: number;
  /** Routing error code from the radio (Mesh.Routing_Error), or QueueStatus.res. */
  code: number;
  reason: string;
  problem: SendProblem;
  /** Who sent the Routing error (our own radio, or the destination); absent for QueueStatus. */
  by?: number;
}

export interface MeshClientEvents {
  state: ClientState;
  linkStatus: LinkStatus;
  /** Config dump finished; the client is ready to send. */
  ready: { myNodeNum: number };
  text: TextEvent;
  position: PositionEvent;
  nodeinfo: NodeInfoEvent;
  /**
   * Any live packet from another node (first copy only), on any port. Lets
   * the app see who is on a channel; a config-dump node DB entry is not
   * proof that a node is around now.
   */
  heard: HeardEvent;
  /** First copy of an app-port message. */
  appMessage: AppMessageEvent;
  /** Same app message id again under a new packet (a sender retry). Lets the app re-send a receipt. */
  appMessageRepeat: AppMessageEvent;
  ack: AckEvent;
  nak: NakEvent;
  queueStatus: { free: number; maxlen: number };
  rebooted: void;
}

export type DeliveryResult =
  | { status: 'acked'; by: number; implicit: boolean }
  /** No ack was requested and the radio accepted the packet. */
  | { status: 'sent' }
  | {
      status: 'failed';
      /** Routing error code, or QueueStatus.res. */
      code: number;
      /** Log-safe name of the code. */
      reason: string;
      problem: SendProblem;
    }
  | { status: 'timeout' }
  | { status: 'cancelled' };

export interface SendHandle {
  /** Meshtastic packet id (also the request_id acks refer to). */
  id: number;
  /** Settles once; never rejects. */
  result: Promise<DeliveryResult>;
}

export interface SendOptions {
  to?: number;
  channel?: number;
  wantAck?: boolean;
  hopLimit?: number;
  /**
   * Send under this packet id instead of a new random one: a resend of a packet whose earlier
   * try has settled. Stock firmware keeps a phone-supplied id
   * (MeshService::handleToRadio picks one only for id 0), so the resend is the same packet to
   * every radio and app: a radio that already has it drops the copy and, for a direct message,
   * acks it again (ReliableRouter::shouldFilterReceived), and a phone de-duplicates it on
   * (from, packet id). Stock clients still see a plain TEXT_MESSAGE_APP.
   */
  id?: number;
}

export type MeshLogger = (
  event: string,
  details?: Record<string, string | number | boolean>,
) => void;

export interface MeshClientOptions {
  transport: Transport;
  random?: RandomSource;
  timers?: Timers;
  now?: () => number;
  /** Minimum gap between writes to the radio. Default 200 ms. */
  pacingMs?: number;
  /**
   * Minimum gap between text messages written to the radio. Default: the
   * firmware's text rate limit plus TEXT_SPACING_MARGIN_MS. Other packets
   * (app messages, admin) go ahead of a text that is waiting.
   */
  textSpacingMs?: number;
  /** Give up waiting for an ack after this long. Default 120 s. */
  ackTimeoutMs?: number;
  /** If no QueueStatus arrives for a write, assume accepted after this long. Default 5 s. */
  queueStatusTimeoutMs?: number;
  /** When the radio says its TX queue is full and goes quiet, try one packet after this long. Default 30 s. */
  queueFullProbeMs?: number;
  /** Retry of a write the link failed while it stayed up. Default WRITE_RETRY. */
  writeRetry?: Partial<Backoff>;
  /** Re-send want_config_id if the config dump stalls (nothing heard) for this long. Default 30 s. */
  handshakeTimeoutMs?: number;
  /** Packet de-duplication window. Default 30 min. */
  dedupTtlMs?: number;
  log?: MeshLogger;
}

interface Outgoing {
  id: number;
  /** Destination node (BROADCAST_ADDR for a broadcast). */
  to: number;
  bytes: Uint8Array;
  /** Wait for a Routing reply (ack/nak) before settling. */
  wantAck: boolean;
  portnum: number;
  resolve: (r: DeliveryResult) => void;
  timer?: TimerHandle;
  /** One begin...commit settings transaction to our radio: its packets go together or not at all. */
  txn?: number;
  /** begin_edit_settings or commit_edit_settings of `txn`. */
  edit?: 'begin' | 'commit';
}

export class MeshClient extends Emitter<MeshClientEvents> {
  private readonly transport: Transport;
  private readonly random: RandomSource;
  private readonly timers: Timers;
  private readonly now: () => number;
  private readonly pacingMs: number;
  private readonly textSpacingMs: number;
  private readonly ackTimeoutMs: number;
  private readonly queueStatusTimeoutMs: number;
  private readonly queueFullProbeMs: number;
  private readonly handshakeTimeoutMs: number;
  private readonly writeRetry: Backoff;
  private readonly log: MeshLogger;

  private _state: ClientState = 'disconnected';
  private linkUp = false;
  private configNonce = 0;
  private handshakeTimer?: TimerHandle;
  private subscriptions: Unsubscribe[] = [];

  private _myNodeNum = 0;
  private _firmwareVersion: string | undefined;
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

  private readonly packetDedup: DedupCache;
  private readonly appDedup: DedupCache;

  private readonly nodeInfoRequestedAt = new Map<number, number>();
  /**
   * When we forgot each node's position (forgetPosition, phone clock in ms), until a live position
   * is heard from it: the radio's node list, handed over again at every connect, never brings an
   * older one back.
   */
  private readonly positionForgottenAt = new Map<number, number>();
  private lastTracerouteAt = Number.NEGATIVE_INFINITY;
  private pendingTraceroute:
    | {
        id: number;
        to: number;
        deadline: number;
        timer: TimerHandle;
        resolve: (r: TracerouteResult) => void;
      }
    | undefined;

  private nextTxn = 1;
  /** The settings transaction whose begin was written and whose commit was not (yet). */
  private openTxn: number | undefined;
  /** A commit was written: the radio is about to reboot. Cleared by the next config dump. */
  private rebootPending = false;
  private rebootTimer?: TimerHandle;
  private settleWaiters: (() => void)[] = [];
  private settingsChain: Promise<unknown> = Promise.resolve();
  /** Our radio's owner as its last config dump gave it (our node record may run ahead). */
  private radioUser: Mesh.User | undefined;
  private closed = false;

  private queue: Outgoing[] = [];
  private awaitingQueueStatus = new Map<number, Outgoing>();
  private awaitingAck = new Map<number, Outgoing>();
  private radioFree = RADIO_TX_QUEUE_SIZE;
  private lastWriteAt = Number.NEGATIVE_INFINITY;
  private lastTextWriteAt = Number.NEGATIVE_INFINITY;
  private writing = false;
  /** The packet being written now (its write has not settled). */
  private inFlight: Outgoing | undefined;
  /** Link drops so far: a write that spans one learns of it even if the link is back already. */
  private linkLosses = 0;
  /** Writes in a row the link failed (reset by a write that went through, or a new link). */
  private writeFailures = 0;
  private pumpTimer?: TimerHandle;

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

    this.subscriptions.push(
      this.transport.onStatus((s) => this.handleStatus(s)),
      this.transport.onFromRadio((b) => this.handleFromRadio(b)),
    );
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

  /** Packets waiting to be written to the radio. */
  get pendingCount(): number {
    return this.queue.length;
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

  /**
   * Resolves once the radio has taken the last settings commit: it rebooted and the link came
   * back with a fresh config dump (or no reboot came within REBOOT_SETTLE_MS), and the client is
   * ready. Immediately when no commit is pending.
   */
  settled(): Promise<void> {
    if (this.isSettled) return Promise.resolve();
    return new Promise((resolve) => this.settleWaiters.push(resolve));
  }

  private get isSettled(): boolean {
    return this.isReady && !this.rebootPending;
  }

  private checkSettled(): void {
    if (!this.isSettled) return;
    for (const w of this.settleWaiters.splice(0)) w();
  }

  private clearReboot(): void {
    if (this.rebootTimer !== undefined) this.timers.clearTimeout(this.rebootTimer);
    this.rebootTimer = undefined;
    if (!this.rebootPending) return;
    this.rebootPending = false;
    this.checkSettled();
    this.pump();
  }

  /** Resolves when the client is ready (immediately if it already is). */
  waitUntilReady(): Promise<void> {
    if (this.isReady) return Promise.resolve();
    return new Promise((resolve) => {
      this.once('ready', () => resolve());
    });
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

  /** Sends an AdminMessage, by default to our own radio. */
  sendAdmin(
    admin: MessageInitShape<typeof Admin.AdminMessageSchema>,
    opts: { to?: number } = {},
  ): SendHandle {
    return this.sendAdminPacket(admin, opts.to);
  }

  private sendAdminPacket(
    admin: MessageInitShape<typeof Admin.AdminMessageSchema>,
    to?: number,
    edit?: { txn: number; edit?: 'begin' | 'commit' },
  ): SendHandle {
    return this.sendPacket({
      portnum: Portnums.PortNum.ADMIN_APP,
      payload: encodeAdmin(admin),
      to: to ?? this._myNodeNum,
      wantAck: false,
      wantResponse: true,
      // The radio answers an admin request with a Routing reply; wait for it like an ack.
      awaitRouting: true,
      ...(edit ? { edit } : {}),
    });
  }

  /**
   * Sends AdminMessages to our own radio. A begin_edit_settings ... commit_edit_settings run
   * is one transaction: if the link drops before its commit is written, the rest of it is
   * never sent (it would land outside the transaction, on a radio that dropped the first half)
   * and every part settles as failed. After the commit, nothing more is written until the radio
   * has rebooted (settled()).
   */
  sendAdminMessages(msgs: readonly AdminMessage[]): SendHandle[] {
    const txn = msgs[0]?.payloadVariant.case === 'beginEditSettings' ? this.nextTxn++ : undefined;
    return msgs.map((m) => {
      const v = m.payloadVariant;
      const edit =
        v.case === 'beginEditSettings'
          ? 'begin'
          : v.case === 'commitEditSettings'
            ? 'commit'
            : undefined;
      const handle = this.sendAdminPacket(
        m,
        undefined,
        txn ? { txn, ...(edit ? { edit } : {}) } : undefined,
      );
      if (!txn && v.case === 'setChannel') {
        // A lone set_channel saves without a reboot, so no config dump will show it: keep our
        // copy of the radio's channels in step once the radio took it.
        void handle.result.then((r) => {
          if (r.status === 'acked' || r.status === 'sent')
            this.channels.set(v.value.index, v.value);
        });
      }
      return handle;
    });
  }

  /** What our radio holds now, for a read-modify-write (provisioning.ts). */
  get currentRadioConfig(): CurrentRadioConfig {
    const user = this.radioUser;
    return {
      ...(this.config.device ? { device: this.config.device } : {}),
      ...(this.config.position ? { position: this.config.position } : {}),
      ...(this.config.lora ? { lora: this.config.lora } : {}),
      ...(this.channels.size ? { channels: this.channels } : {}),
      ...(user
        ? {
            owner: {
              longName: user.longName,
              shortName: user.shortName,
              isLicensed: user.isLicensed,
            },
          }
        : {}),
    };
  }

  /**
   * Changes our radio's settings, one change at a time: each waits until the radio has settled
   * from the one before (its reboot is over), then builds its AdminMessages from the radio's
   * config as it is at that moment (read-modify-write), sends them, and waits for the radio to
   * settle again. Every settings writer goes through here, so two can never interleave or land
   * in each other's reboot. `build` returns no messages when nothing differs.
   */
  applySettings(build: (current: CurrentRadioConfig) => AdminMessage[]): Promise<SettingsResult> {
    const run = async (): Promise<SettingsResult> => {
      await this.settled();
      if (this.closed) return { written: 0, failed: { status: 'cancelled' } };
      const msgs = build(this.currentRadioConfig);
      if (msgs.length === 0) return { written: 0 };
      const results = await Promise.all(this.sendAdminMessages(msgs).map((h) => h.result));
      await this.settled();
      const failed = results.find((r) => r.status !== 'acked' && r.status !== 'sent');
      return failed ? { written: msgs.length, failed } : { written: msgs.length };
    };
    const next = this.settingsChain.then(run, run);
    this.settingsChain = next.catch(() => undefined);
    return next;
  }

  /**
   * Writes our name and initials to our radio (see owner.ts; validate first) in one settings
   * transaction (one reboot), and to our own node record, which is what `sendNodeInfo` shares.
   * Nothing is written when the radio already carries them.
   */
  setOwner(owner: Owner): Promise<SettingsResult> {
    const user = this.nodes.get(this._myNodeNum)?.user;
    if (user) {
      this.updateNode(this._myNodeNum, (n) => {
        n.user = create(Mesh.UserSchema, { ...user, ...owner });
      });
    }
    return this.applySettings((current) => ownerMessages(current, owner));
  }

  /**
   * Brings our radio to a provisioning plan's profile, read-modify-write over the radio's
   * config when its turn comes (applySettings). Writes nothing when the radio already matches.
   * Given a function, the plan is built when its turn comes, so a write queued behind others
   * puts on what is wanted then, never what was wanted when it was queued (undefined: nothing).
   */
  provision(
    plan: ProvisioningPlan | (() => ProvisioningPlan | undefined),
  ): Promise<SettingsResult> {
    return this.applySettings((current) => {
      const p = typeof plan === 'function' ? plan() : plan;
      return p ? buildProvisioningMessages(withCurrent(p, current)) : [];
    });
  }

  /** What provision would write to our radio now for the plan (provisioning.ts). */
  planWrite(plan: ProvisioningPlan): ProvisioningWrite {
    return provisioningWrite(withCurrent(plan, this.currentRadioConfig));
  }

  /** True when our radio already carries the plan's profile (provision would write nothing). */
  matchesPlan(plan: ProvisioningPlan): boolean {
    return this.planWrite(plan) === 'none';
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

  /** Low-level send. A random packet id is chosen unless one is given. */
  sendPacket(
    init: Omit<DataPacketInit, 'id'> & {
      id?: number;
      /** Settle on a Routing reply even without want_ack (local admin requests answer with one). */
      awaitRouting?: boolean;
      /** Part of a settings transaction (sendAdminMessages). */
      edit?: { txn: number; edit?: 'begin' | 'commit' };
    },
  ): SendHandle {
    const { awaitRouting, edit, ...packetInit } = init;
    const id = init.id ?? randomUint32(this.random);
    const to = (init.to ?? BROADCAST_ADDR) >>> 0;
    // As the stock apps do: the hop limit set on our radio (the group's, from the hunt radio profile).
    const hopLimit = init.hopLimit ?? usableHopLimit(this.config.lora?.hopLimit);
    const packet = buildDataPacket({ ...packetInit, id, to, hopLimit }, this._myNodeNum);
    const bytes = encodeToRadio({ payloadVariant: { case: 'packet', value: packet } });
    let resolve!: (r: DeliveryResult) => void;
    const result = new Promise<DeliveryResult>((r) => (resolve = r));
    const item: Outgoing = {
      id,
      to,
      bytes,
      wantAck: (init.wantAck ?? false) || (awaitRouting ?? false),
      portnum: Number(init.portnum),
      resolve,
      ...(edit ? { txn: edit.txn, ...(edit.edit ? { edit: edit.edit } : {}) } : {}),
    };
    this.queue.push(item);
    this.log('tx.queued', {
      id,
      portnum: item.portnum,
      size: init.payload.length,
      queued: this.queue.length,
    });
    this.pump();
    return { id, result };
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

  /** The answer to our traceroute: the request's id comes back as request_id, from the node. */
  private handleTraceroute(p: Mesh.MeshPacket, data: Mesh.Data): void {
    const pending = this.pendingTraceroute;
    if (!pending || data.requestId !== pending.id || p.from >>> 0 !== pending.to) return;
    const report = decodeRouteReport(data.payload);
    if (!report) return;
    this.log('rx.traceroute', { from: p.from, relays: report.towards.relays.length });
    pending.resolve({ status: 'answered', report });
  }

  /** Keeps the BLE link alive. Bypasses the send queue. */
  async heartbeat(): Promise<void> {
    if (!this.linkUp) return;
    await this.transport.write(heartbeat(randomUint32(this.random)));
  }

  // ---- Link status and handshake ----

  private handleStatus(status: LinkStatus): void {
    this.emit('linkStatus', status);
    this.log('link', { status });
    if (status === 'connected') {
      this.linkUp = true;
      this.writeFailures = 0;
      this.startHandshake();
    } else if (status === 'connecting') {
      this.linkUp = false;
      this.clearHandshakeTimer();
      this.setState('connecting');
    } else {
      this.linkUp = false;
      this.clearHandshakeTimer();
      this.onLinkLost();
      this.setState('disconnected');
    }
  }

  private startHandshake(): void {
    this.clearHandshakeTimer();
    let nonce: number;
    do {
      nonce = randomUint32(this.random);
    } while (SPECIAL_CONFIG_NONCES.includes(nonce) || nonce === this.configNonce);
    this.configNonce = nonce;
    this.channels.clear();
    this.setState('configuring');
    this.log('handshake.start', { nonce });
    this.transport.write(wantConfig(nonce)).catch(() => {
      this.log('handshake.writeFailed');
    });
    this.armHandshakeTimer();
  }

  /**
   * (Re)starts the wait for the config dump. It measures silence, not the whole dump: every
   * FromRadio heard while configuring starts it again. A radio with a big node list on a slow
   * Bluetooth link can take longer than handshakeTimeoutMs to hand it all over, and asking again
   * then would restart the dump from the top, every time, so the client would never be ready.
   */
  private armHandshakeTimer(): void {
    this.clearHandshakeTimer();
    this.handshakeTimer = this.timers.setTimeout(() => {
      this.handshakeTimer = undefined;
      if (this.linkUp && this._state === 'configuring') {
        this.log('handshake.timeout');
        this.startHandshake();
      }
    }, this.handshakeTimeoutMs);
  }

  private clearHandshakeTimer(): void {
    if (this.handshakeTimer !== undefined) {
      this.timers.clearTimeout(this.handshakeTimer);
      this.handshakeTimer = undefined;
    }
  }

  private onLinkLost(): void {
    this.linkLosses++;
    if (this.pumpTimer !== undefined) {
      this.timers.clearTimeout(this.pumpTimer);
      this.pumpTimer = undefined;
    }
    // A settings transaction cut before its commit: the radio holds half of it, unsaved (a
    // reboot drops it). Never send the rest outside the transaction; it all failed.
    if (this.openTxn !== undefined) this.failTxn(this.openTxn, 'LINK_LOST');
    // Written before the drop: accepted. One still being written is left to its write: back
    // in the queue if it fails, accepted if it went through (never reported sent before then).
    for (const item of [...this.awaitingQueueStatus.values()]) {
      if (item !== this.inFlight) this.acceptWritten(item);
    }
    this.radioFree = RADIO_TX_QUEUE_SIZE;
    // Admin requests our radio took earlier, whose Routing reply never came (a commit drops the
    // link at once): the radio has them.
    for (const item of [...this.awaitingAck.values()]) {
      if (item.portnum === PORT.admin && item.to === this._myNodeNum) {
        this.finish(item, { status: 'sent' });
      }
    }
    // The link is down: the reboot (if any) is under way. Wait for the next config dump.
    if (this.rebootTimer !== undefined) this.timers.clearTimeout(this.rebootTimer);
    this.rebootTimer = undefined;
  }

  private setState(s: ClientState): void {
    if (this._state === s) return;
    this._state = s;
    this.emit('state', s);
  }

  // ---- Receiving ----

  private handleFromRadio(bytes: Uint8Array): void {
    if (bytes.length === 0) return; // Empty read = drained.
    const fr = decodeFromRadio(bytes);
    if (!fr) {
      this.log('rx.undecodable', { size: bytes.length });
      return;
    }
    const v = fr.payloadVariant;
    // The dump is still coming: keep waiting for the rest of it. Live packets don't count: a
    // radio that never got want_config_id still passes them on, and must be asked again.
    if (
      this._state === 'configuring' &&
      this.handshakeTimer !== undefined &&
      v.case !== undefined &&
      CONFIG_DUMP_PARTS.has(v.case)
    ) {
      this.armHandshakeTimer();
    }
    switch (v.case) {
      case 'myInfo':
        if (this._myNodeNum && this._myNodeNum !== v.value.myNodeNum) {
          // A different radio: forget the old one's node DB.
          this.nodes.clear();
        }
        this._myNodeNum = v.value.myNodeNum;
        break;
      case 'nodeInfo':
        if (v.value.num === this._myNodeNum && v.value.user) this.radioUser = v.value.user;
        this.updateNode(v.value.num, (n) => {
          if (v.value.user) n.user = v.value.user;
          if (v.value.position && this.nodeListPositionKept(v.value.num, v.value.position)) {
            n.position = v.value.position;
          }
          if (v.value.deviceMetrics) {
            n.deviceMetrics = v.value.deviceMetrics;
            n.deviceMetricsAt =
              v.value.num === this._myNodeNum
                ? this.now()
                : v.value.lastHeard
                  ? v.value.lastHeard * 1000
                  : undefined;
          }
          if (v.value.lastHeard) n.lastHeard = v.value.lastHeard;
          if (v.value.snr) {
            n.snr = v.value.snr;
            // The node DB keeps no RSSI: an older packet's would no longer go with this SNR.
            delete n.rssi;
          }
          if (v.value.hopsAway !== undefined) n.hopsAway = v.value.hopsAway;
        });
        break;
      case 'channel':
        this.channels.set(v.value.index, v.value);
        break;
      case 'config': {
        const c = v.value.payloadVariant;
        if (c.case) (this.config as Record<string, unknown>)[c.case] = c.value;
        break;
      }
      case 'moduleConfig': {
        const c = v.value.payloadVariant;
        if (c.case) this.moduleConfig[c.case] = c.value;
        break;
      }
      case 'metadata':
        this._firmwareVersion = v.value.firmwareVersion;
        this.log('radio.metadata', { firmware: v.value.firmwareVersion });
        break;
      case 'configCompleteId':
        if (v.value === this.configNonce && this._state === 'configuring') {
          this.clearHandshakeTimer();
          this.setState('ready');
          this.log('handshake.complete', { nodes: this.nodes.size, channels: this.channels.size });
          this.emit('ready', { myNodeNum: this._myNodeNum });
          // A fresh dump after the link came back: any reboot we waited for is done.
          if (this.rebootTimer === undefined) this.rebootPending = false;
          this.checkSettled();
          this.pump();
        }
        break;
      case 'queueStatus':
        this.handleQueueStatus(v.value);
        break;
      case 'packet':
        this.handlePacket(v.value);
        break;
      case 'rebooted':
        this.log('radio.rebooted');
        this.emit('rebooted', undefined);
        if (this.linkUp) this.startHandshake();
        break;
      default:
        // Log records, file info, newer firmware variants, etc.: ignore.
        break;
    }
  }

  /**
   * Whether a position from the radio's node list may stand for `num`: not when we forgot theirs
   * (forgetPosition) and this one is not dated after that (an undated one could be from before).
   */
  private nodeListPositionKept(num: number, position: Mesh.Position): boolean {
    const forgottenAt = this.positionForgottenAt.get(num);
    return forgottenAt === undefined || position.time * 1000 > forgottenAt;
  }

  private updateNode(num: number, apply: (n: NodeRecord) => void): NodeRecord {
    const n = this.nodes.get(num) ?? { num };
    apply(n);
    this.nodes.set(num, n);
    this.emit('nodeinfo', { node: n });
    return n;
  }

  private handlePacket(p: Mesh.MeshPacket): void {
    if (p.payloadVariant.case !== 'decoded') return; // Not for a channel we have.
    if (p.id !== 0 && !this.packetDedup.checkAndAdd(packetKey(p.from, p.id))) {
      this.log('rx.duplicate', { from: p.from, id: p.id });
      return;
    }
    const data = p.payloadVariant.value;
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
    this.log('rx.packet', {
      from: p.from,
      id: p.id,
      portnum: data.portnum,
      size: data.payload.length,
      pki: p.pkiEncrypted,
    });

    if (p.from !== this._myNodeNum && p.from !== 0) {
      const n = this.nodes.get(p.from);
      if (n || data.portnum !== Portnums.PortNum.ROUTING_APP) {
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
    }

    if (p.from !== this._myNodeNum && p.from !== 0) {
      this.emit('heard', { ...meta, portnum: data.portnum });
    }

    switch (data.portnum as number) {
      case PORT.routing:
        this.handleRouting(p, data);
        break;
      case PORT.text:
        this.emit('text', {
          ...meta,
          text: decodeUtf8(data.payload),
          isDirect: p.to !== BROADCAST_ADDR && p.to === this._myNodeNum,
        });
        break;
      case PORT.position: {
        const position = safeDecode(Mesh.PositionSchema, data.payload);
        if (!position) return;
        this.updateNode(p.from, (n) => {
          n.position = position;
          n.positionAt = this.now();
        });
        // Heard live: kept again (the map decides whether to draw it).
        this.positionForgottenAt.delete(p.from);
        const ev: PositionEvent = { ...meta, position };
        if (position.latitudeI !== undefined && position.longitudeI !== undefined) {
          ev.lat = position.latitudeI / 1e7;
          ev.lon = position.longitudeI / 1e7;
        }
        this.emit('position', ev);
        break;
      }
      case PORT.telemetry: {
        const metrics = decodeDeviceMetrics(data.payload);
        if (!metrics) return;
        const num = this.originOf(p);
        if (!num) return;
        this.updateNode(num, (n) => {
          n.deviceMetrics = metrics;
          n.deviceMetricsAt = this.now();
        });
        break;
      }
      case PORT.nodeInfo: {
        const user = safeDecode(Mesh.UserSchema, data.payload);
        if (!user) break;
        this.updateNode(p.from, (n) => {
          // Like the radio's node DB: a public key, once known, is never replaced by another
          // (firmware NodeDB::updateUser). Mirror that so hasPublicKey tells what the radio has.
          const known = n.user?.publicKey;
          if (known?.length === PUBLIC_KEY_BYTES) user.publicKey = known;
          n.user = user;
        });
        break;
      }
      case PORT.traceroute:
        this.handleTraceroute(p, data);
        break;
      case HUNTCLUB_PORT: {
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
        break;
      }
      default:
        break;
    }
  }

  /** The node a packet came from: our own radio's packets for the phone may say from = 0. */
  private originOf(p: Mesh.MeshPacket): number {
    return p.from === 0 ? this._myNodeNum : p.from;
  }

  private handleRouting(p: Mesh.MeshPacket, data: Mesh.Data): void {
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

  // ---- Send queue ----

  private handleQueueStatus(qs: Mesh.QueueStatus): void {
    this.radioFree = qs.free;
    this.emit('queueStatus', { free: qs.free, maxlen: qs.maxlen });
    const item = this.awaitingQueueStatus.get(qs.meshPacketId);
    if (item) {
      this.awaitingQueueStatus.delete(item.id);
      if (item.timer !== undefined) this.timers.clearTimeout(item.timer);
      item.timer = undefined;
      if (qs.res !== 0) {
        const failed = queueRejection(qs.res);
        this.log('tx.rejected', { id: item.id, code: qs.res });
        this.finish(item, { status: 'failed', ...failed });
        this.emit('nak', { packetId: item.id, ...failed });
      } else {
        this.onAccepted(item);
      }
    }
    // Fresh queue info: drop any pending probe/pacing timer and re-evaluate now.
    if (this.pumpTimer !== undefined) {
      this.timers.clearTimeout(this.pumpTimer);
      this.pumpTimer = undefined;
    }
    this.pump();
  }

  /**
   * A settings transaction that can't finish (the link dropped, or one of its writes failed): every
   * part of it settles as failed and the rest is never written, since outside the transaction it
   * would land on a radio holding only part of it, unsaved. The next settings write starts afresh.
   */
  private failTxn(txn: number, reason: 'LINK_LOST' | 'WRITE_FAILED'): void {
    if (this.openTxn === txn) this.openTxn = undefined;
    const failed = { status: 'failed', code: 0, reason, problem: 'radio' } as const;
    const cut = (i: Outgoing) => i.txn === txn;
    for (const item of [...this.awaitingQueueStatus.values(), ...this.awaitingAck.values()]) {
      if (cut(item)) this.finish(item, failed);
    }
    const rest = this.queue.filter(cut);
    this.queue = this.queue.filter((i) => !cut(i));
    for (const item of rest) this.finish(item, failed);
    this.log('tx.settingsCut', { dropped: rest.length });
  }

  /**
   * A write the link failed while it stayed up: the queue goes again after a backoff, so a packet
   * waiting (an Ask for a Hand) never waits for other traffic. A dropped link waits for the next
   * handshake instead.
   */
  private retryAfterWriteFailure(): void {
    this.writeFailures++;
    if (!this.linkUp || this.pumpTimer !== undefined) return;
    this.pumpTimer = this.timers.setTimeout(
      () => {
        this.pumpTimer = undefined;
        this.pump();
      },
      backoffDelay(this.writeFailures, this.writeRetry),
    );
  }

  /**
   * A packet the link wrote to the radio before it dropped, so no QueueStatus will come: it made
   * it into the radio's mesh queue (firmware drops only its BLE queues), so it is accepted. An
   * admin request to our radio settles as sent, since its Routing reply never comes either.
   */
  private acceptWritten(item: Outgoing): void {
    this.awaitingQueueStatus.delete(item.id);
    if (item.timer !== undefined) this.timers.clearTimeout(item.timer);
    item.timer = undefined;
    if (item.portnum === PORT.admin && item.to === this._myNodeNum) {
      this.finish(item, { status: 'sent' });
    } else {
      this.onAccepted(item);
    }
  }

  private onAccepted(item: Outgoing): void {
    if (!item.wantAck) {
      this.finish(item, { status: 'sent' });
      return;
    }
    this.awaitingAck.set(item.id, item);
    item.timer = this.timers.setTimeout(() => {
      item.timer = undefined;
      this.log('tx.ackTimeout', { id: item.id });
      this.finish(item, { status: 'timeout' });
    }, this.ackTimeoutMs);
  }

  /** A packet for one other node (not a broadcast, not our own radio). */
  private isRemoteDirect(item: Outgoing): boolean {
    return isRemoteDirect(item.to, this._myNodeNum);
  }

  private finish(item: Outgoing, result: DeliveryResult): void {
    if (item.timer !== undefined) this.timers.clearTimeout(item.timer);
    item.timer = undefined;
    this.awaitingAck.delete(item.id);
    this.awaitingQueueStatus.delete(item.id);
    item.resolve(result);
  }

  private cancelAll(): void {
    for (const item of [
      ...this.queue,
      ...this.awaitingQueueStatus.values(),
      ...this.awaitingAck.values(),
    ]) {
      this.finish(item, { status: 'cancelled' });
    }
    this.queue = [];
    if (this.pumpTimer !== undefined) this.timers.clearTimeout(this.pumpTimer);
    this.pumpTimer = undefined;
  }

  private pump(): void {
    if (this._state !== 'ready' || !this.linkUp || this.writing || this.pumpTimer !== undefined)
      return;
    // The radio is about to reboot from a commit: anything written now would be lost with it.
    if (this.rebootPending) return;
    if (this.queue.length === 0) return;
    if (this.radioFree - this.awaitingQueueStatus.size <= 0) {
      // Radio TX queue is full: wait for a QueueStatus with free slots. If none
      // comes (the radio only reports on change), probe with one packet later.
      if (this.awaitingQueueStatus.size === 0) {
        this.pumpTimer = this.timers.setTimeout(() => {
          this.pumpTimer = undefined;
          this.radioFree = Math.max(this.radioFree, 1);
          this.pump();
        }, this.queueFullProbeMs);
      }
      return;
    }
    // Firmware drops a text sent too soon after the last one: let other packets
    // go first, and hold texts (in order) until the window has passed.
    const textWait = this.lastTextWriteAt + this.textSpacingMs - this.now();
    const index = textWait > 0 ? this.queue.findIndex((i) => i.portnum !== PORT.text) : 0;
    const wait = Math.max(this.lastWriteAt + this.pacingMs - this.now(), index < 0 ? textWait : 0);
    if (wait > 0) {
      this.pumpTimer = this.timers.setTimeout(() => {
        this.pumpTimer = undefined;
        this.pump();
      }, wait);
      return;
    }
    const [item] = this.queue.splice(index, 1) as [Outgoing];
    if (item.edit === 'begin') this.openTxn = item.txn;
    if (item.edit === 'commit') {
      this.openTxn = undefined;
      this.rebootPending = true;
      this.rebootTimer = this.timers.setTimeout(() => {
        this.rebootTimer = undefined;
        this.log('radio.noReboot');
        this.clearReboot();
      }, REBOOT_SETTLE_MS);
    }
    this.writing = true;
    this.inFlight = item;
    const losses = this.linkLosses;
    this.lastWriteAt = this.now();
    const textBefore = this.lastTextWriteAt;
    if (item.portnum === PORT.text) this.lastTextWriteAt = this.lastWriteAt;
    this.awaitingQueueStatus.set(item.id, item);
    this.log('tx.write', { id: item.id, portnum: item.portnum });
    this.transport.write(item.bytes).then(
      () => {
        this.writing = false;
        this.inFlight = undefined;
        this.writeFailures = 0;
        if (this.linkLosses !== losses && this.awaitingQueueStatus.has(item.id)) {
          // Written as the link dropped (a commit's reboot can drop it and bring it back first).
          this.acceptWritten(item);
        } else if (this.awaitingQueueStatus.has(item.id) && item.timer === undefined) {
          item.timer = this.timers.setTimeout(() => {
            item.timer = undefined;
            if (!this.awaitingQueueStatus.delete(item.id)) return;
            // Older firmware may not send QueueStatus: assume accepted.
            this.onAccepted(item);
            this.pump();
          }, this.queueStatusTimeoutMs);
        }
        this.pump();
      },
      () => {
        // The write failed (the link dropped, or a GATT error on a link that stays up). The
        // radio never got it, so it doesn't count against the text limit.
        this.writing = false;
        this.inFlight = undefined;
        this.lastTextWriteAt = textBefore;
        this.awaitingQueueStatus.delete(item.id);
        this.log('tx.writeFailed', { id: item.id });
        if (item.edit === 'commit') {
          // The radio never got the commit: no reboot is coming.
          this.rebootPending = false;
          if (this.rebootTimer !== undefined) this.timers.clearTimeout(this.rebootTimer);
          this.rebootTimer = undefined;
          this.checkSettled();
        }
        if (item.txn !== undefined) {
          // A settings transaction goes whole or not at all: this part and the rest fail.
          this.finish(item, {
            status: 'failed',
            code: 0,
            reason: 'WRITE_FAILED',
            problem: 'radio',
          });
          this.failTxn(item.txn, 'WRITE_FAILED');
        } else {
          // Back at the front: it goes first once the link takes writes again.
          this.queue.unshift(item);
        }
        this.retryAfterWriteFailure();
      },
    );
  }
}

/** The plan over the radio's config (what the plan says of it wins). */
const withCurrent = (plan: ProvisioningPlan, current: CurrentRadioConfig): ProvisioningPlan => ({
  ...plan,
  current: { ...current, ...(plan.current ?? {}) },
});

function safeDecode<T extends Parameters<typeof fromBinary>[0]>(schema: T, bytes: Uint8Array) {
  try {
    return fromBinary<T>(schema, bytes);
  } catch {
    return undefined;
  }
}
