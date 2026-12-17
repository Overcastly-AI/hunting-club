/**
 * MeshClient's link to its radio (MeshClient.ts): the client's state, the want_config_id
 * handshake with a random nonce on every `connected` status (the radio forgets the phone on each
 * disconnect), the config dump read into the node DB (nodeDb.ts), and the heartbeat. Live traffic
 * goes on to the send queue and receiver through LinkTraffic.
 */
import { Mesh } from './protobufs';
import { SPECIAL_CONFIG_NONCES, decodeFromRadio, heartbeat, wantConfig } from './codec/radio';
import { randomUint32, type RandomSource } from './random';
import type { TimerHandle } from './runtime';
import type { LinkStatus, Transport } from './transport';
import type { ClientContext } from './meshClientContext';
import type { ClientState } from './meshClientTypes';
import type { NodeDb } from './nodeDb';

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

/** What the link hands on: its ups and downs, and the radio's live traffic. */
export interface LinkTraffic {
  /** The link came up (the handshake starts next). */
  up(): void;
  /** The link dropped. */
  lost(): void;
  /** The config dump is complete: the client is ready. */
  ready(): void;
  queueStatus(qs: Mesh.QueueStatus): void;
  packet(p: Mesh.MeshPacket): void;
}

export interface LinkDeps extends ClientContext {
  readonly transport: Pick<Transport, 'write'>;
  readonly random: RandomSource;
  /** Re-send want_config_id if the config dump stalls (nothing heard) for this long. */
  readonly handshakeTimeoutMs: number;
  readonly db: Pick<
    NodeDb,
    | 'nodes'
    | 'channels'
    | 'myNodeNum'
    | 'applyMyInfo'
    | 'applyNodeInfo'
    | 'applyConfig'
    | 'applyMetadata'
  >;
  readonly traffic: LinkTraffic;
}

export class Link {
  private readonly deps: LinkDeps;
  private clientState: ClientState = 'disconnected';
  private linkUp = false;
  private configNonce = 0;
  private handshakeTimer?: TimerHandle;

  constructor(deps: LinkDeps) {
    this.deps = deps;
  }

  get state(): ClientState {
    return this.clientState;
  }

  get isUp(): boolean {
    return this.linkUp;
  }

  /** MeshClient.connect: connecting, unless the link is up already. */
  connecting(): void {
    if (!this.linkUp) this.setState('connecting');
  }

  /** MeshClient.close: the link is closed. */
  closed(): void {
    this.linkUp = false;
    this.clearHandshakeTimer();
    this.setState('disconnected');
  }

  /** Keeps the BLE link alive. Bypasses the send queue. */
  async heartbeat(): Promise<void> {
    if (!this.linkUp) return;
    await this.deps.transport.write(heartbeat(randomUint32(this.deps.random)));
  }

  handleStatus(status: LinkStatus): void {
    this.deps.emit('linkStatus', status);
    this.deps.log('link', { status });
    if (status === 'connected') {
      this.linkUp = true;
      this.deps.traffic.up();
      this.startHandshake();
    } else if (status === 'connecting') {
      this.linkUp = false;
      this.clearHandshakeTimer();
      this.setState('connecting');
    } else {
      this.linkUp = false;
      this.clearHandshakeTimer();
      this.deps.traffic.lost();
      this.setState('disconnected');
    }
  }

  handleFromRadio(bytes: Uint8Array): void {
    if (bytes.length === 0) return; // Empty read = drained.
    const fr = decodeFromRadio(bytes);
    if (!fr) {
      this.deps.log('rx.undecodable', { size: bytes.length });
      return;
    }
    const v = fr.payloadVariant;
    this.noteDumpPart(v.case);
    const { db, traffic } = this.deps;
    switch (v.case) {
      case 'myInfo':
        db.applyMyInfo(v.value.myNodeNum);
        break;
      case 'nodeInfo':
        db.applyNodeInfo(v.value);
        break;
      case 'channel':
        db.channels.set(v.value.index, v.value);
        break;
      case 'config':
      case 'moduleConfig':
        db.applyConfig(v);
        break;
      case 'metadata':
        db.applyMetadata(v.value.firmwareVersion);
        this.deps.log('radio.metadata', { firmware: v.value.firmwareVersion });
        break;
      case 'configCompleteId':
        if (v.value === this.configNonce && this.clientState === 'configuring') {
          this.completeHandshake();
        }
        break;
      case 'queueStatus':
        traffic.queueStatus(v.value);
        break;
      case 'packet':
        traffic.packet(v.value);
        break;
      case 'rebooted':
        this.deps.log('radio.rebooted');
        this.deps.emit('rebooted', undefined);
        if (this.linkUp) this.startHandshake();
        break;
      default:
        // Log records, file info, newer firmware variants, etc.: ignore.
        break;
    }
  }

  private setState(s: ClientState): void {
    if (this.clientState === s) return;
    this.clientState = s;
    this.deps.emit('state', s);
  }

  private startHandshake(): void {
    this.clearHandshakeTimer();
    let nonce: number;
    do {
      nonce = randomUint32(this.deps.random);
    } while (SPECIAL_CONFIG_NONCES.includes(nonce) || nonce === this.configNonce);
    this.configNonce = nonce;
    this.deps.db.channels.clear();
    this.setState('configuring');
    this.deps.log('handshake.start', { nonce });
    this.deps.transport.write(wantConfig(nonce)).catch(() => {
      this.deps.log('handshake.writeFailed');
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
    this.handshakeTimer = this.deps.timers.setTimeout(() => {
      this.handshakeTimer = undefined;
      if (this.linkUp && this.clientState === 'configuring') {
        this.deps.log('handshake.timeout');
        this.startHandshake();
      }
    }, this.deps.handshakeTimeoutMs);
  }

  private clearHandshakeTimer(): void {
    if (this.handshakeTimer !== undefined) {
      this.deps.timers.clearTimeout(this.handshakeTimer);
      this.handshakeTimer = undefined;
    }
  }

  /** The config dump is complete: the client is ready. */
  private completeHandshake(): void {
    this.clearHandshakeTimer();
    this.setState('ready');
    const { nodes, channels, myNodeNum } = this.deps.db;
    this.deps.log('handshake.complete', { nodes: nodes.size, channels: channels.size });
    this.deps.emit('ready', { myNodeNum });
    this.deps.traffic.ready();
  }

  /**
   * The dump is still coming: keep waiting for the rest of it. Live packets don't count: a
   * radio that never got want_config_id still passes them on, and must be asked again.
   */
  private noteDumpPart(part: string | undefined): void {
    if (
      this.clientState === 'configuring' &&
      this.handshakeTimer !== undefined &&
      part !== undefined &&
      CONFIG_DUMP_PARTS.has(part)
    ) {
      this.armHandshakeTimer();
    }
  }
}
