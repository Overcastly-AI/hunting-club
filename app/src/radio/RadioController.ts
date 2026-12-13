import {
  Emitter,
  type MeshClient,
  type Owner,
  type SignalInput,
  type TracerouteResult,
  type Unsubscribe,
} from '@huntclub/mesh';

import type { PairedRadio } from '../db/pairedRadio';
import type { BluetoothAccess } from '../permissions/bluetooth';
import {
  INITIAL_SNAPSHOT,
  channelsOf,
  linkStateFor,
  radioInfoOf,
  waitsOnBluetoothPermission,
  type RadioControllerDeps,
  type RadioSnapshot,
} from './radioLink';
import { newRadioSession, type RadioSession as Session } from './radioSession';
import type { FoundRadio } from './scan';

/**
 * Owns the radio link: one transport + MeshClient at a time, the remembered
 * radio, and the state screens render. Pure TypeScript so it can be tested
 * with the mesh FakeRadio; RadioProvider exposes it to React.
 */
export class RadioController extends Emitter<{ change: RadioSnapshot; client: MeshClient | null }> {
  private snapshot: RadioSnapshot = INITIAL_SNAPSHOT;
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
    // Written in its own settings change (one reboot), after any other in flight; retried until
    // the radio takes it, and only then shown as the radio's.
    this.session!.owner.write(owner);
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
    this.set(INITIAL_SNAPSHOT);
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
    session.owner.stop();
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
    const radio = radioInfoOf(client);
    if (radio) this.set({ radio });
  }

  private refreshChannels(client: MeshClient): void {
    this.set({ channels: channelsOf(client) });
  }

  private async start(
    target: PairedRadio,
    opts: { retryFirstConnect: boolean; remember: boolean },
  ): Promise<void> {
    await this.stop({ keepBackground: true });
    // The app wants a link now, while it is on screen (launch, pairing, a reconnect): Android
    // refuses to start the background service once the app has left the screen.
    this.deps.background.start();
    const session = newRadioSession(this.deps, target, opts.retryFirstConnect, (client, owner) =>
      this.ownerWritten(client, owner),
    );
    const { client } = session;
    this.session = session;
    this.emit('client', client);
    this.set({ repairNeeded: false, radio: null, channels: [] });

    this.watch(session, target, opts.remember);

    this.set({ link: 'connecting' });
    try {
      await client.connect();
      // Paired only once remembered: a radio that could not be saved is a failed pairing.
      if (opts.remember) await session.remembering;
    } catch (error) {
      // The transport keeps retrying a remembered radio (retryFirstConnect), event or not.
      if (opts.retryFirstConnect) this.retrying(session);
      else if (this.session === session) await this.stop();
      throw error;
    }
  }

  /** Saves the radio as remembered; shown as remembered only once it is saved. */
  private async remember(session: Session, target: PairedRadio): Promise<void> {
    const remembered = { ...target, pairedAt: this.now() };
    await this.deps.store.save(remembered);
    if (this.session === session) this.set({ pairedRadio: remembered });
  }

  /** The radio took the hunter's name (OwnerWriter): shown as its own, if still linked. */
  private ownerWritten(client: MeshClient, owner: Owner): void {
    const { radio } = this.snapshot;
    if (this.client === client && radio) this.set({ radio: { ...radio, ...owner } });
  }

  /** The session's transport is retrying on its own (BleTransport's contract): "reconnecting". */
  private retrying(session: Session): void {
    session.retrying = true;
    this.refreshLink(session);
  }

  /** Follows one session's link: its status, the radio's state and who it is, retries, re-pairing. */
  private watch(session: Session, target: PairedRadio, remember: boolean): void {
    const { client, transport } = session;
    session.subscriptions.push(
      transport.onStatus((status) => {
        session.transportStatus = status;
        if (status === 'disconnected' && session.autoReconnect) session.retrying = true;
        if (status === 'connected') {
          session.retrying = false;
          session.autoReconnect = true;
          // Already running from start(); tries again if that start was refused.
          this.deps.background.start();
          if (remember) {
            session.remembering = this.remember(session, target);
            // pair() waits for the first; a later one that fails leaves it remembered as it was.
            session.remembering.catch(() => undefined);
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
          this.retrying(session);
          // A link that keeps failing may have lost its permission (taken back in Settings).
          void this.bluetoothAllowed(session);
        }),
      );
    }
    if (transport.onRepairNeeded) {
      session.subscriptions.push(transport.onRepairNeeded(() => this.set({ repairNeeded: true })));
    }
  }
}
