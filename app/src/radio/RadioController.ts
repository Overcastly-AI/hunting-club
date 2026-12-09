import {
  MeshClient,
  Protobufs,
  type ClientState,
  type LinkStatus,
  type MeshClientOptions,
  type Owner,
  type SignalInput,
  type Transport,
  type TracerouteResult,
  type Unsubscribe,
  channelDisplayName,
  Emitter,
  nodeId,
  presetName,
  regionName,
  roleName,
} from '@huntclub/mesh';

import type { PairedRadio } from '../db/pairedRadio';
import type { AwayState } from '../notifications/away';
import type { BluetoothAccess } from '../permissions/bluetooth';
import type { FoundRadio } from './scan';

/** Where the app remembers its paired radio (SQLite in the app, in-memory in tests). */
export type PairedRadioStore = {
  load(): Promise<PairedRadio | null>;
  save(radio: PairedRadio): Promise<void>;
  clear(): Promise<void>;
};

/** Link events the BLE transport adds beyond the mesh Transport interface. */
export type LinkEvents = {
  onReconnecting?(cb: () => void): Unsubscribe;
  onRepairNeeded?(cb: () => void): Unsubscribe;
};

export type CreateTransport = (
  radio: PairedRadio,
  opts: { retryFirstConnect: boolean },
) => Transport & LinkEvents;

/**
 * Keeps the app alive while it wants a radio link (Android foreground service); no-ops elsewhere.
 * `start` is called when the app starts wanting a link, `stop` when it no longer does.
 */
export type BackgroundLink = { start(): void; stop(): void };

/**
 * - `none`: no radio paired.
 * - `connecting`: Bluetooth link being set up.
 * - `loading`: linked; reading the radio's settings (config handshake).
 * - `ready`: can send and receive.
 * - `reconnecting`: link dropped; retrying with backoff.
 * - `disconnected`: not linked and not retrying.
 * - `permissionDenied`: Bluetooth is refused for the app (only Settings changes it); not retrying.
 * - `permissionNeeded`: iOS has not asked for Bluetooth on this phone yet; the app explains first.
 */
export type RadioLinkState =
  | 'none'
  | 'connecting'
  | 'loading'
  | 'ready'
  | 'reconnecting'
  | 'disconnected'
  | 'permissionDenied'
  | 'permissionNeeded';

/** The link waits on the Bluetooth permission (refused, or not asked yet). */
export const waitsOnBluetoothPermission = (link: RadioLinkState): boolean =>
  link === 'permissionDenied' || link === 'permissionNeeded';

export type RadioInfo = {
  nodeNum: number;
  /** Meshtastic node id, e.g. "!1a2b3c4d". */
  nodeId: string;
  longName?: string;
  shortName?: string;
  /** DeviceMetrics.battery_level as the radio sent it; read it with describeBattery. */
  batteryLevel?: number;
  /** When the radio last reported its battery (phone clock, ms). */
  batteryAt?: number;
  firmwareVersion?: string;
  /** LoRa region and modem preset, as other Meshtastic apps name them (Advanced settings only). */
  region?: string;
  preset?: string;
  /** Device role ("Client"), as other Meshtastic apps name it (Advanced settings only). */
  role?: string;
};

/** A channel on the radio; `name` as the radio shows it (an unnamed one by its preset). */
export type ChannelInfo = { index: number; name: string; primary: boolean };

export type RadioSnapshot = {
  link: RadioLinkState;
  /** Phone and radio disagree about pairing: show "Forget and re-pair". */
  repairNeeded: boolean;
  pairedRadio: PairedRadio | null;
  radio: RadioInfo | null;
  channels: ChannelInfo[];
};

export type RadioControllerDeps = {
  store: PairedRadioStore;
  createTransport: CreateTransport;
  background: BackgroundLink;
  /** Extra MeshClient options (random source, timers, logger). */
  clientOptions?: Omit<MeshClientOptions, 'transport'>;
  now?: () => number;
  /**
   * Whether Bluetooth may be used, found without asking (permissions/bluetooth). Checked before a
   * remembered radio is linked and whenever the link starts retrying; defaults to granted.
   */
  bluetoothAccess?: () => Promise<BluetoothAccess>;
  /**
   * The app's own Bluetooth ask (explain, then the system prompt, then Settings on refusal);
   * resolves true once Bluetooth may be used. Only ever run from a tap (allowBluetooth).
   */
  askBluetooth?: () => Promise<boolean>;
  /**
   * On screen or away: a link waiting on the permission is checked again on each return, and the
   * map's redraws pause while away (RadioProvider, connectMapData).
   */
  away?: AwayState;
};

export function linkStateFor(
  client: ClientState,
  transport: LinkStatus,
  retrying: boolean,
): RadioLinkState {
  if (client === 'ready') return 'ready';
  if (transport === 'connected') return 'loading';
  if (transport === 'connecting') return retrying ? 'reconnecting' : 'connecting';
  return retrying ? 'reconnecting' : 'disconnected';
}

export const PRIMARY_CHANNEL = 0;

const INITIAL: RadioSnapshot = {
  link: 'none',
  repairNeeded: false,
  pairedRadio: null,
  radio: null,
  channels: [],
};

type Session = {
  client: MeshClient;
  transport: Transport & LinkEvents;
  transportStatus: LinkStatus;
  retrying: boolean;
  subscriptions: Unsubscribe[];
};

/**
 * Owns the radio link: one transport + MeshClient at a time, the remembered
 * radio, and the state screens render. Pure TypeScript so it can be tested
 * with the mesh FakeRadio; RadioProvider exposes it to React.
 */
export class RadioController extends Emitter<{ change: RadioSnapshot; client: MeshClient | null }> {
  private snapshot: RadioSnapshot = INITIAL;
  private session: Session | null = null;
  private readonly deps: RadioControllerDeps;
  private readonly now: () => number;
  private disposed = false;
  private offAway: (() => void) | null = null;

  constructor(deps: RadioControllerDeps) {
    super();
    this.deps = deps;
    this.now = deps.now ?? Date.now;
  }

  readonly getSnapshot = (): RadioSnapshot => this.snapshot;

  readonly subscribe = (cb: () => void): Unsubscribe => this.on('change', cb);

  /** The current session's MeshClient (null when there is no radio link). */
  get client(): MeshClient | null {
    return this.session?.client ?? null;
  }

  /**
   * Reconnects to the remembered radio, if any, once Bluetooth is allowed (never asking: a refusal
   * shows as `permissionDenied`, iOS not yet asked as `permissionNeeded`). Call once on launch.
   */
  async init(): Promise<void> {
    this.offAway ??=
      this.deps.away?.onChange((away) => {
        if (!away) void this.retryWaitingLink();
      }) ?? null;
    const remembered = await this.deps.store.load();
    if (this.disposed || !remembered) return;
    this.set({ pairedRadio: remembered });
    if (!(await this.bluetoothAllowed())) return;
    await this.start(remembered, { retryFirstConnect: true, remember: false }).catch(
      () => undefined,
    );
  }

  /** Connects to a radio from a scan and remembers it once the link is up. Rejects if it can't connect. */
  pair = (found: FoundRadio): Promise<void> =>
    this.start(
      { peripheralId: found.id, name: found.name, pairedAt: this.now() },
      { retryFirstConnect: false, remember: true },
    );

  /** Retries the remembered radio (once Bluetooth is allowed). */
  reconnect = async (): Promise<void> => {
    const { pairedRadio } = this.snapshot;
    if (!pairedRadio || !(await this.bluetoothAllowed())) return;
    await this.start(pairedRadio, { retryFirstConnect: true, remember: false });
  };

  /** A tap on "Allow Bluetooth": the app's ask, then the remembered radio links. */
  allowBluetooth = async (): Promise<void> => {
    if (this.deps.askBluetooth && !(await this.deps.askBluetooth())) return;
    await this.reconnect();
  };

  /**
   * Writes the hunter's name and initials to the linked radio (Meshtastic
   * owner). Returns false when the radio isn't ready to take it.
   */
  setOwner = (owner: Owner): boolean => {
    const client = this.session?.client;
    if (!client || client.state !== 'ready' || !this.snapshot.radio) return false;
    // Written in its own settings change (one reboot), after any other in flight.
    void client.setOwner(owner);
    this.set({ radio: { ...this.snapshot.radio, ...owner } });
    return true;
  };

  /**
   * What the linked radio knows of another node's signal (its node DB record: last heard, SNR,
   * RSSI, hops); undefined with no link or for a node it has never heard. Read it with
   * @huntclub/mesh readSignal on each tick.
   */
  signalOf = (node: number): SignalInput | undefined => {
    const client = this.client;
    return client && node >>> 0 !== client.myNodeNum ? client.nodes.get(node >>> 0) : undefined;
  };

  /** Check signal: a rate-limited stock traceroute to one node (MeshClient.traceroute). */
  checkSignal = (node: number): Promise<TracerouteResult> =>
    this.client?.traceroute(node) ?? Promise.resolve({ status: 'notSent' });

  /** Disconnects and forgets the remembered radio. */
  forget = async (): Promise<void> => {
    await this.stop();
    await this.deps.store.clear();
    this.set(INITIAL);
  };

  async dispose(): Promise<void> {
    this.disposed = true;
    this.offAway?.();
    this.offAway = null;
    await this.stop();
  }

  // ---- Internals ----

  private set(patch: Partial<RadioSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.emit('change', this.snapshot);
  }

  /** Ends the session. `keepBackground`: another session follows at once (no service restart). */
  private async stop({ keepBackground = false } = {}): Promise<void> {
    if (!keepBackground) this.deps.background.stop();
    const session = this.session;
    if (!session) return;
    this.session = null;
    this.emit('client', null);
    for (const off of session.subscriptions) off();
    await session.client.close().catch(() => undefined);
    this.set({ link: 'disconnected' });
  }

  /**
   * Checks the Bluetooth permission without asking. Not allowed: ends any session (no retrying
   * forever against a refusal) and shows why; the link comes back by itself once it is allowed
   * (retryWaitingLink, on the app's return to the screen) or through reconnect.
   */
  private async bluetoothAllowed(session: Session | null = null): Promise<boolean> {
    const access = this.deps.bluetoothAccess
      ? await this.deps.bluetoothAccess().catch((): BluetoothAccess => 'granted')
      : 'granted';
    if (access === 'granted' || this.disposed) return access === 'granted';
    // A check for one session that has since been replaced says nothing about the new one.
    if (session && this.session !== session) return false;
    await this.stop();
    this.set({ link: access === 'ask' ? 'permissionNeeded' : 'permissionDenied' });
    return false;
  }

  /** Back on screen: a link that waited on the permission tries again (it may be allowed now). */
  private async retryWaitingLink(): Promise<void> {
    const { link, pairedRadio } = this.snapshot;
    if (!pairedRadio || !waitsOnBluetoothPermission(link)) return;
    await this.reconnect().catch(() => undefined);
  }

  private refreshLink(session: Session): void {
    if (this.session !== session) return;
    this.set({
      link: linkStateFor(session.client.state, session.transportStatus, session.retrying),
    });
  }

  private refreshRadio(client: MeshClient): void {
    const num = client.myNodeNum;
    if (!num) return;
    const node = client.nodes.get(num);
    this.set({
      radio: {
        nodeNum: num,
        nodeId: nodeId(num),
        longName: node?.user?.longName,
        shortName: node?.user?.shortName,
        batteryLevel: node?.deviceMetrics?.batteryLevel,
        batteryAt: node?.deviceMetricsAt,
        firmwareVersion: client.firmwareVersion,
        region: regionName(client.config.lora) ?? undefined,
        preset: presetName(client.config.lora) ?? undefined,
        role: roleName(client.config.device) ?? undefined,
      },
    });
  }

  private refreshChannels(client: MeshClient): void {
    this.set({
      channels: [...client.channels.values()]
        .filter((c) => c.settings && c.role !== Protobufs.Channel.Channel_Role.DISABLED)
        .map((c) => ({
          index: c.index,
          name: channelDisplayName(c.settings?.name ?? '', client.config.lora),
          primary: c.role === Protobufs.Channel.Channel_Role.PRIMARY,
        })),
    });
  }

  private async start(
    target: PairedRadio,
    opts: { retryFirstConnect: boolean; remember: boolean },
  ): Promise<void> {
    await this.stop({ keepBackground: true });
    // The app wants a link now, while it is on screen (launch, pairing, a reconnect): Android
    // refuses to start the background service once the app has left the screen.
    this.deps.background.start();
    const transport = this.deps.createTransport(target, {
      retryFirstConnect: opts.retryFirstConnect,
    });
    const client = new MeshClient({ ...this.deps.clientOptions, transport });
    const session: Session = {
      client,
      transport,
      transportStatus: 'disconnected',
      retrying: false,
      subscriptions: [],
    };
    this.session = session;
    this.emit('client', client);
    this.set({ repairNeeded: false, radio: null, channels: [] });

    session.subscriptions.push(
      transport.onStatus((status) => {
        session.transportStatus = status;
        if (status === 'connected') {
          session.retrying = false;
          // Already running from start(); tries again if that start was refused.
          this.deps.background.start();
          if (opts.remember) {
            const remembered = { ...target, pairedAt: this.now() };
            void this.deps.store.save(remembered);
            this.set({ pairedRadio: remembered });
          }
        }
        this.refreshLink(session);
      }),
      client.on('state', () => this.refreshLink(session)),
      client.on('ready', () => {
        this.refreshRadio(client);
        this.refreshChannels(client);
      }),
      client.on('nodeinfo', ({ node }) => {
        if (node.num === client.myNodeNum) this.refreshRadio(client);
      }),
    );
    if (transport.onReconnecting) {
      session.subscriptions.push(
        transport.onReconnecting(() => {
          session.retrying = true;
          this.refreshLink(session);
          // A link that keeps failing may have lost its permission (taken back in Settings).
          void this.bluetoothAllowed(session);
        }),
      );
    }
    if (transport.onRepairNeeded) {
      session.subscriptions.push(transport.onRepairNeeded(() => this.set({ repairNeeded: true })));
    }

    this.set({ link: 'connecting' });
    try {
      await client.connect();
    } catch (error) {
      if (!opts.retryFirstConnect && this.session === session) await this.stop();
      throw error;
    }
  }
}
