/**
 * TRACEROUTE_APP payloads (meshtastic.RouteDiscovery), the way stock firmware fills them
 * (TraceRouteModule): the phone sends an empty RouteDiscovery to one node with want_response;
 * every radio that relays it adds its node number to `route` and the SNR it heard it at to
 * `snr_towards`; the destination answers with the same message, filling `route_back` and
 * `snr_back` on the way home. The last entry of each SNR list is the SNR at the receiving end
 * (the destination for `snr_towards`, our own radio for `snr_back`).
 *
 * SNRs travel as dB × 4. A hop the firmware could not measure (a relay running firmware too old
 * to add itself) is filled in as node BROADCAST_ADDR with SNR TRACEROUTE_UNKNOWN_SNR.
 */
import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { Mesh } from '../protobufs';

/** Firmware's scale for RouteDiscovery SNRs: stored as dB × 4 (int8). */
export const TRACEROUTE_SNR_SCALE = 4;

/** Firmware's marker for a hop whose SNR is unknown (INT8_MIN). */
export const TRACEROUTE_UNKNOWN_SNR = -128;

/** One direction of a traceroute. */
export type RoutePath = {
  /** Relays between the two radios, in order (BROADCAST_ADDR for one that is unknown). */
  relays: number[];
  /** SNR in dB at each receiving radio, in order; null where firmware could not measure it. */
  snr: (number | null)[];
};

export type RouteReport = {
  towards: RoutePath;
  /** The way back; undefined when the answer came from firmware too old to record it. */
  back?: RoutePath;
};

/** The request: an empty RouteDiscovery, which every radio on the way fills in. */
export function encodeTracerouteRequest(): Uint8Array {
  return toBinary(Mesh.RouteDiscoverySchema, create(Mesh.RouteDiscoverySchema));
}

const readSnr = (scaled: number): number | null =>
  scaled === TRACEROUTE_UNKNOWN_SNR ? null : scaled / TRACEROUTE_SNR_SCALE;

/** A RouteDiscovery answer, with SNRs in dB; undefined for bad bytes. */
export function decodeRouteReport(payload: Uint8Array): RouteReport | undefined {
  let r: Mesh.RouteDiscovery;
  try {
    r = fromBinary(Mesh.RouteDiscoverySchema, payload);
  } catch {
    return undefined;
  }
  const towards = { relays: [...r.route], snr: r.snrTowards.map(readSnr) };
  // Firmware before 2.5 sends no way back at all: no relays and no SNRs.
  if (r.routeBack.length === 0 && r.snrBack.length === 0) return { towards };
  return { towards, back: { relays: [...r.routeBack], snr: r.snrBack.map(readSnr) } };
}

/** A RouteDiscovery as a radio would send it back (tests and the fake radio). SNRs in dB. */
export function encodeRouteReport(report: RouteReport): Uint8Array {
  const scale = (snr: number | null) =>
    snr === null ? TRACEROUTE_UNKNOWN_SNR : Math.round(snr * TRACEROUTE_SNR_SCALE);
  return toBinary(
    Mesh.RouteDiscoverySchema,
    create(Mesh.RouteDiscoverySchema, {
      route: report.towards.relays,
      snrTowards: report.towards.snr.map(scale),
      routeBack: report.back?.relays ?? [],
      snrBack: report.back?.snr.map(scale) ?? [],
    }),
  );
}
