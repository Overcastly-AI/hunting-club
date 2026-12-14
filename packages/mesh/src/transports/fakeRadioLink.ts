/**
 * FakeRadio's link to the phone (FakeTransport.ts): the Transport methods, the link dropping and
 * coming back, and the config dump. Everything is delivered on the microtask queue.
 */
import { Channel, Config, Mesh, Portnums } from '../protobufs';
import { DEFAULT_CHANNEL_NAME, channelHash, expandPsk } from '../codec/channelUrl';
import { bytesEqual } from '../runtime';
import { promised } from '@huntclub/shared';
import { BROADCAST_ADDR, decodeToRadio, encodeFromRadio } from '../codec/radio';
import type { LinkStatus, Unsubscribe } from '../transport';
import type { FromRadioInit, InjectedPacketFields, MeshPacketInit } from './fakeRadioTypes';
import { FakeRadioState } from './fakeRadioState';

export abstract class FakeRadioLink extends FakeRadioState {
  protected abstract handlePhonePacket(p: Mesh.MeshPacket): void;

  // ---- Transport ----
  // Each answers as an async method would (a throw rejects), its work done at once.

  connect(): Promise<void> {
    return promised(() => this.connectNow());
  }

  private connectNow(): void {
    if (this.connected) return;
    this.emitStatus('connecting');
    this.connected = true;
    this.configured = false;
    this.emitStatus('connected');
  }

  disconnect(): Promise<void> {
    return promised(() => this.disconnectNow());
  }

  private disconnectNow(): void {
    if (!this.connected) return;
    this.connected = false;
    this.configured = false;
    this.outbox = [];
    this.emitStatus('disconnected');
  }

  write(bytes: Uint8Array): Promise<void> {
    return promised(() => this.writeNow(bytes));
  }

  private writeNow(bytes: Uint8Array): void {
    if (!this.connected) throw new Error('FakeRadio: not connected');
    const msg = decodeToRadio(bytes);
    this.writes.push(msg);
    const v = msg.payloadVariant;
    switch (v.case) {
      case 'wantConfigId':
        this.lastPhoneTextAt = undefined; // the firmware's limit is per connection
        this.sendConfigDump(v.value);
        break;
      case 'packet':
        this.handlePhonePacket(v.value);
        break;
      default:
        break; // heartbeat, disconnect: nothing to answer.
    }
  }

  onFromRadio(cb: (bytes: Uint8Array) => void): Unsubscribe {
    this.fromRadioListeners.add(cb);
    return () => this.fromRadioListeners.delete(cb);
  }

  onStatus(cb: (status: LinkStatus) => void): Unsubscribe {
    this.statusListeners.add(cb);
    return () => this.statusListeners.delete(cb);
  }

  /** The BLE link drops (radio out of range, phone Bluetooth off...). */
  override dropLink(): void {
    if (!this.connected) return;
    this.connected = false;
    this.configured = false;
    this.outbox = [];
    this.emitStatus('disconnected');
  }

  /** The transport reconnects by itself (like a BLE auto-reconnect). */
  override restoreLink(): void {
    if (this.connected) return;
    this.emitStatus('connecting');
    this.connected = true;
    this.emitStatus('connected');
  }

  protected emitStatus(s: LinkStatus): void {
    for (const cb of [...this.statusListeners]) cb(s);
  }

  protected deliverRaw(bytes: Uint8Array): void {
    if (!this.connected) return;
    this.outbox.push(bytes);
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    void Promise.resolve().then(() => {
      this.flushScheduled = false;
      const frames = this.outbox;
      this.outbox = [];
      for (const f of frames) {
        if (!this.connected) return;
        for (const cb of [...this.fromRadioListeners]) cb(f);
      }
    });
  }

  /** Packets for the phone wait until it has finished the config handshake. */
  protected deliverPacket(bytes: Uint8Array): void {
    if (this.connected && this.configured) this.deliverRaw(bytes);
    else this.pendingForPhone.push(bytes);
  }

  protected sendConfigDump(nonce: number): void {
    this.handshakes++;
    this.configured = false;
    const send = (v: FromRadioInit['payloadVariant']) =>
      this.deliverRaw(encodeFromRadio({ payloadVariant: v }));
    send({
      case: 'myInfo',
      value: { myNodeNum: this.nodeNum, rebootCount: 1, minAppVersion: 30200 },
    });
    send({
      case: 'nodeInfo',
      value: {
        num: this.nodeNum,
        user: this.user,
        lastHeard: 1_764_100_000,
        ...(this.deviceMetrics ? { deviceMetrics: this.deviceMetrics } : {}),
      },
    });
    send({
      case: 'metadata',
      value: { firmwareVersion: this.firmwareVersion, hasBluetooth: true, hasPKC: true },
    });
    for (const ch of this.channels) if (ch) send({ case: 'channel', value: ch });
    for (const [name, value] of Object.entries(this.config)) {
      send({
        case: 'config',
        value: { payloadVariant: { case: name, value } as Config.Config['payloadVariant'] },
      });
    }
    send({
      case: 'moduleConfig',
      value: { payloadVariant: { case: 'mqtt', value: { enabled: false } } },
    });
    for (const [num, user] of this.knownNodes) {
      send({ case: 'nodeInfo', value: { num, user, lastHeard: 1_764_099_000, snr: 5 } });
    }
    send({ case: 'configCompleteId', value: nonce });
    this.configured = true;
    const pending = this.pendingForPhone.splice(0);
    for (const b of pending) this.deliverRaw(b);
  }

  /** Delivers a packet to the phone as if heard over the air. */
  injectPacket(packet: MeshPacketInit): void {
    this.deliverPacket(encodeFromRadio({ payloadVariant: { case: 'packet', value: packet } }));
  }

  /** Delivers a decoded packet on any port. `requestId` goes into Data. */
  injectData(
    from: number,
    portnum: Portnums.PortNum | number,
    payload: Uint8Array,
    packet: InjectedPacketFields & { requestId?: number } = {},
  ): void {
    const { requestId, ...rest } = packet;
    this.injectPacket({
      from,
      to: BROADCAST_ADDR,
      id: this.nextPacketId++,
      ...rest,
      payloadVariant: {
        case: 'decoded',
        value: { portnum: portnum as Portnums.PortNum, payload, requestId: requestId ?? 0 },
      },
    });
  }

  /** Index of our channel matching the given name + key, or -1. */
  channelIndexFor(name: string, psk: Uint8Array): number {
    const wantHash = channelHash({ name, psk });
    const wantKey = expandPsk(psk);
    for (const ch of this.channels) {
      if (!ch?.settings || ch.role === Channel.Channel_Role.DISABLED) continue;
      if (channelHash(ch.settings) !== wantHash) continue;
      if ((ch.settings.name || DEFAULT_CHANNEL_NAME) !== (name || DEFAULT_CHANNEL_NAME)) continue;
      if (bytesEqual(expandPsk(ch.settings.psk), wantKey)) return ch.index;
    }
    return -1;
  }
}
