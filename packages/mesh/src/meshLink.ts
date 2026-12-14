/**
 * MeshClient's link and handshake (MeshClient.ts): the want_config_id handshake with a random
 * nonce on every `connected` status (the radio forgets the phone on each disconnect), and the
 * config dump read into the node DB, channels and config.
 */
import { Mesh } from './protobufs';
import { PORT } from './codec/ports';
import {
  RADIO_TX_QUEUE_SIZE,
  SPECIAL_CONFIG_NONCES,
  decodeFromRadio,
  wantConfig,
} from './codec/radio';
import { randomUint32 } from './random';
import type { TimerHandle } from './runtime';
import type { LinkStatus } from './transport';
import { MeshSendQueue } from './meshSendQueue';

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

export abstract class MeshLink extends MeshSendQueue {
  protected configNonce = 0;
  protected handshakeTimer?: TimerHandle;
  /**
   * When we forgot each node's position (forgetPosition, phone clock in ms), until a live position
   * is heard from it: the radio's node list, handed over again at every connect, never brings an
   * older one back.
   */
  protected readonly positionForgottenAt = new Map<number, number>();

  protected abstract handlePacket(p: Mesh.MeshPacket): void;

  protected handleStatus(status: LinkStatus): void {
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

  protected startHandshake(): void {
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
  protected armHandshakeTimer(): void {
    this.clearHandshakeTimer();
    this.handshakeTimer = this.timers.setTimeout(() => {
      this.handshakeTimer = undefined;
      if (this.linkUp && this._state === 'configuring') {
        this.log('handshake.timeout');
        this.startHandshake();
      }
    }, this.handshakeTimeoutMs);
  }

  protected clearHandshakeTimer(): void {
    if (this.handshakeTimer !== undefined) {
      this.timers.clearTimeout(this.handshakeTimer);
      this.handshakeTimer = undefined;
    }
  }

  protected onLinkLost(): void {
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

  protected handleFromRadio(bytes: Uint8Array): void {
    if (bytes.length === 0) return; // Empty read = drained.
    const fr = decodeFromRadio(bytes);
    if (!fr) {
      this.log('rx.undecodable', { size: bytes.length });
      return;
    }
    const v = fr.payloadVariant;
    this.noteDumpPart(v.case);
    switch (v.case) {
      case 'myInfo':
        this.applyMyInfo(v.value.myNodeNum);
        break;
      case 'nodeInfo':
        this.applyNodeInfo(v.value);
        break;
      case 'channel':
        this.channels.set(v.value.index, v.value);
        break;
      case 'config':
      case 'moduleConfig':
        this.applyConfig(v);
        break;
      case 'metadata':
        this._firmwareVersion = v.value.firmwareVersion;
        this.log('radio.metadata', { firmware: v.value.firmwareVersion });
        break;
      case 'configCompleteId':
        if (v.value === this.configNonce && this._state === 'configuring') this.completeHandshake();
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
  protected nodeListPositionKept(num: number, position: Mesh.Position): boolean {
    const forgottenAt = this.positionForgottenAt.get(num);
    return forgottenAt === undefined || position.time * 1000 > forgottenAt;
  }

  /** A node from the radio's node list (config dump): what it says of that node. */
  private applyNodeInfo(info: Mesh.NodeInfo): void {
    if (info.num === this._myNodeNum && info.user) this.radioUser = info.user;
    this.updateNode(info.num, (n) => {
      if (info.user) n.user = info.user;
      if (info.position && this.nodeListPositionKept(info.num, info.position)) {
        n.position = info.position;
      }
      if (info.deviceMetrics) {
        n.deviceMetrics = info.deviceMetrics;
        n.deviceMetricsAt =
          info.num === this._myNodeNum
            ? this.now()
            : info.lastHeard
              ? info.lastHeard * 1000
              : undefined;
      }
      if (info.lastHeard) n.lastHeard = info.lastHeard;
      if (info.snr) {
        n.snr = info.snr;
        // The node DB keeps no RSSI: an older packet's would no longer go with this SNR.
        delete n.rssi;
      }
      if (info.hopsAway !== undefined) n.hopsAway = info.hopsAway;
    });
  }

  /** The config dump is complete: the client is ready. */
  private completeHandshake(): void {
    this.clearHandshakeTimer();
    this.setState('ready');
    this.log('handshake.complete', { nodes: this.nodes.size, channels: this.channels.size });
    this.emit('ready', { myNodeNum: this._myNodeNum });
    // A fresh dump after the link came back: any reboot we waited for is done.
    if (this.rebootTimer === undefined) this.rebootPending = false;
    this.checkSettled();
    this.pump();
  }

  /**
   * The dump is still coming: keep waiting for the rest of it. Live packets don't count: a
   * radio that never got want_config_id still passes them on, and must be asked again.
   */
  private noteDumpPart(part: string | undefined): void {
    if (
      this._state === 'configuring' &&
      this.handshakeTimer !== undefined &&
      part !== undefined &&
      CONFIG_DUMP_PARTS.has(part)
    ) {
      this.armHandshakeTimer();
    }
  }

  /** Our radio's node number, from its my_info. */
  private applyMyInfo(myNodeNum: number): void {
    if (this._myNodeNum && this._myNodeNum !== myNodeNum) {
      // A different radio: forget the old one's node DB.
      this.nodes.clear();
    }
    this._myNodeNum = myNodeNum;
  }

  /** A config or module config section from the dump, kept by its name. */
  private applyConfig(
    v: Extract<Mesh.FromRadio['payloadVariant'], { case: 'config' | 'moduleConfig' }>,
  ): void {
    const c = v.value.payloadVariant;
    if (!c.case) return;
    if (v.case === 'config') (this.config as Record<string, unknown>)[c.case] = c.value;
    else this.moduleConfig[c.case] = c.value;
  }
}
