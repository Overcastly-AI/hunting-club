/**
 * Test doubles for the radio link. No real radio is available to agents, so
 * MeshClient is tested against:
 *
 * - FakeRadio: a scripted Meshtastic radio that implements Transport. It
 *   answers want_config_id with a config dump, answers each phone send with
 *   QueueStatus and a Routing ack/nak, applies local AdminMessages, and can
 *   inject arbitrary FromRadio frames or received packets.
 * - FakeAir: an in-memory "air" shared by several FakeRadios, so two clients
 *   can text each other. It only delivers to radios with a matching channel
 *   (name + key) and can inject duplicate rebroadcasts, the way relays do.
 *
 * Direct messages follow firmware 2.5+ (src/mesh/Router.cpp, ReliableRouter.cpp): they are
 * encrypted to the destination's public key from its NodeInfo, whatever channel either radio is
 * on. The sender's radio refuses one when it has no key for the destination
 * (PKI_SEND_FAIL_PUBLIC_KEY, as the QueueStatus result and a Routing reply). The destination
 * answers on its primary channel: an ack, PKI_UNKNOWN_PUBKEY when it has no key for the sender
 * (the sender's radio then sends it its NodeInfo), or NO_CHANNEL when it cannot read it (an old
 * key, or a direct text that was not public-key encrypted). A reply the sender cannot read ends
 * in MAX_RETRANSMIT. Keys are pinned: a NodeInfo never replaces a key a radio already holds.
 *
 * Settings follow stock AdminModule semantics (src/modules/AdminModule.cpp, Channels.cpp):
 * - set_config replaces a whole sub-config and set_channel a whole channel; firmware fixes up
 *   what it must (LoRa custom modem fields, a NodeInfo interval under the minimum) and demotes
 *   any other PRIMARY when a new one is set.
 * - Inside begin_edit_settings, changes live in RAM until commit_edit_settings saves them; the
 *   commit drops BLE and reboots. A reboot loses anything unsaved. Outside a transaction each
 *   change saves at once; a changed owner or a config that needs it reboots
 *   FIRMWARE_REBOOT_DELAY_MS later (BLE stays up meanwhile), and set_channel never reboots.
 * - Anything firmware would refuse or silently change is recorded in `violations`.
 * - A radio transmits only with a region, tx_enabled and a PRIMARY channel, and two radios hear
 *   each other only on the same region, preset and frequency slot (the primary's name).
 * - Positions: the radio broadcasts its own (GPS, or the phone's last one) on the first channel
 *   with a non-zero position_precision, and none when every channel has 0.
 *
 * Everything is delivered asynchronously on the microtask queue (no timers, except a delayed
 * reboot), so tests can drive time with Jest fake timers.
 */
import { encodeUtf8 } from '../runtime';
import { create } from '@bufbuild/protobuf';
import { Mesh, Portnums } from '../protobufs';
import { BROADCAST_ADDR, encodeFromRadio, encodeRouting } from '../codec/radio';
import { encodeDeviceMetrics } from '../codec/telemetry';
import type { FromRadioInit, DeviceMetricsInit, InjectedPacketFields } from './fakeRadioTypes';
import { FakeRadioAir } from './fakeRadioAir';

export { FakeAir, type FakeAirOptions } from './fakeAir';
export {
  QUEUE_FULL_RES,
  STOCK_DEFAULT_CHANNEL,
  STOCK_POSITION_CONFIG,
  TEST_PSK,
  fakePublicKey,
  type AckMode,
  type AirPacket,
  type AirReply,
  type AirResult,
  type FakeRadioOptions,
  type InjectedPacketFields,
} from './fakeRadioTypes';

export class FakeRadio extends FakeRadioAir {
  /** Sends any FromRadio frame to the phone. */
  injectFromRadio(init: FromRadioInit): void {
    this.deliverRaw(encodeFromRadio(init));
  }

  /** Sends raw bytes to the phone (e.g. garbage or a frame from newer firmware). */
  injectRaw(bytes: Uint8Array): void {
    this.deliverRaw(bytes);
  }

  /** Delivers a text message to the phone as if heard from `from`. */
  injectText(from: number, text: string, packet: InjectedPacketFields = {}): void {
    this.injectData(from, Portnums.PortNum.TEXT_MESSAGE_APP, encodeUtf8(text), packet);
  }

  /** Delivers a TELEMETRY_APP device-metrics packet as if heard from `from`. */
  injectTelemetry(
    from: number,
    metrics: DeviceMetricsInit,
    packet: InjectedPacketFields = {},
  ): void {
    this.injectData(from, Portnums.PortNum.TELEMETRY_APP, encodeDeviceMetrics(metrics), packet);
  }

  /**
   * This radio's own periodic telemetry for the phone (firmware's
   * DeviceTelemetryModule sends one about every minute while connected).
   * Also updates the metrics the next config dump reports.
   */
  injectOwnTelemetry(metrics: DeviceMetricsInit): void {
    this.deviceMetrics = metrics;
    this.injectTelemetry(this.nodeNum, metrics, { to: BROADCAST_ADDR });
  }

  /** Delivers a Routing ack (NONE) or nak for one of the phone's packets. */
  injectRouting(requestId: number, error: Mesh.Routing_Error, from = this.nodeNum): void {
    this.injectData(from, Portnums.PortNum.ROUTING_APP, encodeRouting(error), {
      id: this.nextPacketId++,
      to: this.nodeNum,
      requestId,
    });
  }

  /** MeshPackets the phone has written so far. */
  sentPackets(): Mesh.MeshPacket[] {
    return this.writes
      .filter((w) => w.payloadVariant.case === 'packet')
      .map((w) => w.payloadVariant.value as Mesh.MeshPacket);
  }

  /** Nonces of every want_config_id the phone sent. */
  configNonces(): number[] {
    return this.writes
      .filter((w) => w.payloadVariant.case === 'wantConfigId')
      .map((w) => w.payloadVariant.value as number);
  }

  /**
   * New keys, as after a factory reset. Radios that heard the old key keep it (keys are pinned),
   * so their direct messages to us fail until they forget us.
   */
  regenerateKeys(publicKey: Uint8Array): void {
    this.user = create(Mesh.UserSchema, { ...this.user, publicKey });
  }

  /** Lets queued phone sends leave the TX queue (when drainTxQueue is false). */
  drainQueue(): void {
    this.txInFlight = 0;
    this.deliverRaw(
      encodeFromRadio({
        payloadVariant: {
          case: 'queueStatus',
          value: { res: 0, free: this.queueSize, maxlen: this.queueSize, meshPacketId: 0 },
        },
      }),
    );
  }
}
