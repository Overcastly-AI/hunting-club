/**
 * FakeRadio's link to the phone (FakeTransport.ts): the Transport methods, the link dropping and
 * coming back, the config dump, and what the radio hands the phone. Everything is delivered on
 * the microtask queue.
 */
import { Config, Mesh, Portnums } from '../protobufs';
import { promised } from '@huntclub/shared';
import { BROADCAST_ADDR, decodeToRadio, encodeFromRadio } from '../codec/radio';
import type { LinkStatus, Unsubscribe } from '../transport';
import type {
  FromRadioInit,
  InjectedPacketFields,
  MeshPacketInit,
  RadioControls,
} from './fakeRadioTypes';
import type { RadioState } from './fakeRadioState';

/** What the link hands the radio's handling of the phone's packets (fakeRadioPhone.ts). */
export interface PhoneTraffic {
  /** A want_config_id: firmware's text rate limit starts over (it is per connection). */
  readonly configRequested: () => void;
  readonly packet: (p: Mesh.MeshPacket) => void;
}

export interface PhoneLinkDeps {
  readonly state: RadioState;
  readonly controls: Pick<RadioControls, 'firmwareVersion' | 'deviceMetrics'>;
  readonly traffic: PhoneTraffic;
}

export class PhoneLink {
  private readonly deps: PhoneLinkDeps;
  private connected = false;
  private configured = false;
  private readonly statusListeners = new Set<(s: LinkStatus) => void>();
  private readonly fromRadioListeners = new Set<(b: Uint8Array) => void>();
  /** Packets received while the phone was away; replayed after the next config dump. */
  private readonly pendingForPhone: Uint8Array[] = [];
  private outbox: Uint8Array[] = [];
  private flushScheduled = false;

  constructor(deps: PhoneLinkDeps) {
    this.deps = deps;
  }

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
    return promised(() => this.drop());
  }

  write(bytes: Uint8Array): Promise<void> {
    return promised(() => this.writeNow(bytes));
  }

  private writeNow(bytes: Uint8Array): void {
    if (!this.connected) throw new Error('FakeRadio: not connected');
    const msg = decodeToRadio(bytes);
    this.deps.state.writes.push(msg);
    const v = msg.payloadVariant;
    switch (v.case) {
      case 'wantConfigId':
        this.deps.traffic.configRequested();
        this.sendConfigDump(v.value);
        break;
      case 'packet':
        this.deps.traffic.packet(v.value);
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
  drop(): void {
    if (!this.connected) return;
    this.connected = false;
    this.configured = false;
    this.outbox = [];
    this.emitStatus('disconnected');
  }

  /** The transport reconnects by itself (like a BLE auto-reconnect). */
  restore(): void {
    if (this.connected) return;
    this.emitStatus('connecting');
    this.connected = true;
    this.emitStatus('connected');
  }

  private emitStatus(s: LinkStatus): void {
    for (const cb of [...this.statusListeners]) cb(s);
  }

  /** Sends bytes to the phone now (lost while the link is down). */
  deliverRaw(bytes: Uint8Array): void {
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
  deliverPacket(bytes: Uint8Array): void {
    if (this.connected && this.configured) this.deliverRaw(bytes);
    else this.pendingForPhone.push(bytes);
  }

  private sendConfigDump(nonce: number): void {
    const { state, controls } = this.deps;
    state.handshakes++;
    this.configured = false;
    const send = (v: FromRadioInit['payloadVariant']) =>
      this.deliverRaw(encodeFromRadio({ payloadVariant: v }));
    send({
      case: 'myInfo',
      value: { myNodeNum: state.nodeNum, rebootCount: 1, minAppVersion: 30200 },
    });
    send({
      case: 'nodeInfo',
      value: {
        num: state.nodeNum,
        user: state.user,
        lastHeard: 1_764_100_000,
        ...(controls.deviceMetrics ? { deviceMetrics: controls.deviceMetrics } : {}),
      },
    });
    send({
      case: 'metadata',
      value: { firmwareVersion: controls.firmwareVersion, hasBluetooth: true, hasPKC: true },
    });
    for (const ch of state.channels) if (ch) send({ case: 'channel', value: ch });
    for (const [name, value] of Object.entries(state.config)) {
      send({
        case: 'config',
        value: { payloadVariant: { case: name, value } as Config.Config['payloadVariant'] },
      });
    }
    send({
      case: 'moduleConfig',
      value: { payloadVariant: { case: 'mqtt', value: { enabled: false } } },
    });
    for (const [num, user] of state.knownNodes) {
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
      id: this.deps.state.nextId(),
      ...rest,
      payloadVariant: {
        case: 'decoded',
        value: { portnum: portnum as Portnums.PortNum, payload, requestId: requestId ?? 0 },
      },
    });
  }
}
