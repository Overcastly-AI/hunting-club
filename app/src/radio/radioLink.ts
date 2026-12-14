import {
  Protobufs,
  channelDisplayName,
  nodeId,
  presetName,
  regionName,
  roleName,
  type ClientState,
  type LinkStatus,
  type MeshClient,
  type MeshClientOptions,
  type Transport,
  type Unsubscribe,
} from '@huntclub/mesh';

import type { PairedRadio } from '../db/pairedRadio';
import type { AwayState } from '../notifications/away';
import type { BluetoothAccess } from '../permissions/bluetooth';

/** Where the app remembers its paired radio (SQLite in the app, in-memory in tests). */
export type PairedRadioStore = {
  load(): Promise<PairedRadio | null>;
  save(radio: PairedRadio): Promise<void>;
  clear(): Promise<void>;
};

/**
 * Pairing connected, but the phone could not save the radio (PairedRadioStore.save failed): the
 * pairing failed for a reason the PIN has nothing to do with.
 */
export class RadioNotSavedError extends Error {
  constructor(cause: unknown) {
    super('The paired radio could not be saved', { cause });
    this.name = 'RadioNotSavedError';
  }
}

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
 * - `permissionNeeded`: Bluetooth not allowed yet and the phone may still ask (iOS not asked on this
 *   phone; Android not allowed, BluetoothAccess `ask`); the app explains first.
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

/** A paired radio's link is up or being set up (not stopped, nor waiting on the permission). */
export const isLinked = (link: RadioLinkState, paired: boolean): boolean =>
  paired && link !== 'none' && link !== 'disconnected' && !waitsOnBluetoothPermission(link);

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

/** No radio paired: the snapshot before one is, and after Forget. */
export const INITIAL_SNAPSHOT: RadioSnapshot = {
  link: 'none',
  repairNeeded: false,
  pairedRadio: null,
  radio: null,
  channels: [],
};

/** The linked radio as the screens show it, from what it told us; null before it said who it is. */
export function radioInfoOf(client: MeshClient): RadioInfo | null {
  const num = client.myNodeNum;
  if (!num) return null;
  const node = client.nodes.get(num);
  return {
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
  };
}

/** The radio's channels in use (not disabled), as the screens show them. */
export function channelsOf(client: MeshClient): ChannelInfo[] {
  return [...client.channels.values()]
    .filter((c) => c.settings && c.role !== Protobufs.Channel.Channel_Role.DISABLED)
    .map((c) => ({
      index: c.index,
      name: channelDisplayName(c.settings?.name ?? '', client.config.lora),
      primary: c.role === Protobufs.Channel.Channel_Role.PRIMARY,
    }));
}
