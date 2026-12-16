/**
 * MeshClient's public shapes (MeshClient.ts): its options, events, node records, send handles and
 * delivery results, and the timing constants it runs on.
 */
import { Mesh } from './protobufs';
import type { AppMessage } from './codec/appPort';
import type { DeviceMetrics } from './codec/telemetry';
import type { RouteReport } from './codec/traceroute';
import type { RandomSource } from './random';
import type { Backoff, Timers } from './runtime';
import type { LinkStatus, Transport } from './transport';
import { FIRMWARE_REBOOT_DELAY_MS } from './firmware';
import type { SendProblem } from './delivery';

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
   * When the node's last position was taken, phone clock in ms: when this phone received it, or
   * the time in it when that is older (an old fix sent or relayed late; @huntclub/shared
   * positionTakenAt). The map dates a position by this: a radio with no GPS or clock sends
   * positions with no time, and another radio's clock can be off.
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
  /**
   * True once the link handed the packet to our radio (it left the phone); false when it settled
   * without that (cancelled, or never written). Settles once; never rejects. A packet queued while
   * the link is down stays unsettled here until the link takes it.
   */
  written: Promise<boolean>;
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
