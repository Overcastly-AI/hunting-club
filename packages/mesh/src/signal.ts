/**
 * How well we hear another radio, from what stock firmware already gives the phone: the SNR and
 * RSSI of each packet it hands over (MeshPacket rx_snr, rx_rssi), how many relays it came through
 * (hop_start − hop_limit), NodeInfo snr / hops_away / last_heard from the node DB, and a
 * traceroute's per-hop SNRs on request. This file decides the reading; the app's copy words it.
 *
 * Honesty rule: the SNR and RSSI of a relayed packet are measured between our radio and the last
 * relay, not the person's radio. A reading says which (`route`), and only a traceroute measures
 * every hop.
 */
import { BROADCAST_ADDR } from './codec/radio';
import type { RouteReport } from './codec/traceroute';
import { describeFreshness, SECOND_MS } from '@huntclub/shared';

/**
 * The one set of thresholds for Strong / OK / Weak (and `SignalLevel`, the one scale every signal
 * reading uses: the mesh's and the Bluetooth scan's). A reading is Strong at or above `strong`,
 * OK at or above `ok`, Weak below. With both SNR and RSSI, the weaker of the two wins.
 *
 * SNR: LongFast (SF11) still decodes down to about −17.5 dB, so −7 dB leaves ~10 dB of margin
 * (Strong) and −15 dB only ~2.5 dB (below it, Weak: a step away from losing the link). RSSI:
 * −115 dBm and −126 dBm, near a LoRa radio's noise floor for these bandwidths. These are the
 * cut-offs the stock Meshtastic Android app uses for its signal indicator, so a hunter comparing
 * the two apps sees the same answer.
 */
export const SIGNAL_THRESHOLDS = {
  snrDb: { strong: -7, ok: -15 },
  rssiDbm: { strong: -115, ok: -126 },
  /**
   * The phone hearing a radio over Bluetooth (its advertisement's RSSI in the pairing scan list):
   * a different link from LoRa, a few metres not kilometres, so its own cut-offs.
   */
  bleRssiDbm: { strong: -70, ok: -85 },
} as const;

export type SignalLevel = 'strong' | 'ok' | 'weak';

const LEVELS: readonly SignalLevel[] = ['weak', 'ok', 'strong'];

const rank = (value: number, t: { strong: number; ok: number }) =>
  value >= t.strong ? 2 : value >= t.ok ? 1 : 0;

/** Strong, OK or Weak from an SNR (dB) and, when known, an RSSI (dBm). */
export function signalLevel(snrDb: number, rssiDbm?: number): SignalLevel {
  const bySnr = rank(snrDb, SIGNAL_THRESHOLDS.snrDb);
  if (rssiDbm === undefined) return LEVELS[bySnr]!;
  return LEVELS[Math.min(bySnr, rank(rssiDbm, SIGNAL_THRESHOLDS.rssiDbm))]!;
}

/** Strong, OK or Weak from a Bluetooth scan's RSSI (dBm): how well the phone hears a radio. */
export function bleSignalLevel(rssiDbm: number): SignalLevel {
  return LEVELS[rank(rssiDbm, SIGNAL_THRESHOLDS.bleRssiDbm)]!;
}

/** How a packet reached us: straight from the person's radio, or through relays. */
export type SignalRoute =
  | { kind: 'direct' }
  | { kind: 'relayed'; relays: number }
  /** Firmware before 2.3 does not say (hop_start 0). */
  | { kind: 'unknown' };

export function signalRoute(hopsAway: number | undefined): SignalRoute {
  if (hopsAway === undefined || !Number.isInteger(hopsAway) || hopsAway < 0) {
    return { kind: 'unknown' };
  }
  return hopsAway === 0 ? { kind: 'direct' } : { kind: 'relayed', relays: hopsAway };
}

/** What a node record gives (MeshClient's NodeRecord fits). */
export type SignalInput = {
  /** Unix seconds this radio last heard the node. */
  lastHeard?: number;
  /** dB, of the last packet heard from it (or from the last relay). */
  snr?: number;
  /** dBm, likewise; absent when only the radio's node DB is known. */
  rssi?: number;
  hopsAway?: number;
};

export type MeshSignal =
  /**
   * Heard lately. `level` is null when no SNR is known yet. When `route` is relayed, `level` is
   * the last hop's (our radio to the nearest relay), never the person's own radio.
   */
  | { kind: 'heard'; level: SignalLevel | null; route: SignalRoute }
  /** Not heard for `ageMs` (the freshness rule's faded window: 10 min or more). */
  | { kind: 'quiet'; ageMs: number }
  /** Never heard on this radio. */
  | { kind: 'never' };

/**
 * The one reading of how well we hear a person's radio now. Its age follows the position
 * freshness rule (@huntclub/shared freshness.ts): once a radio has not been heard for the faded
 * window, the last SNR says nothing about now, so it is "not heard for N min" instead.
 */
export function readSignal(node: SignalInput | undefined, now: number): MeshSignal {
  const heardAt = node?.lastHeard ? node.lastHeard * SECOND_MS : undefined;
  const fresh = describeFreshness(heardAt, now);
  if (fresh.freshness === 'faded') {
    return fresh.ageMs === null ? { kind: 'never' } : { kind: 'quiet', ageMs: fresh.ageMs };
  }
  const level =
    node?.snr !== undefined && Number.isFinite(node.snr) ? signalLevel(node.snr, node.rssi) : null;
  return { kind: 'heard', level, route: signalRoute(node?.hopsAway) };
}

/** What a traceroute found: the whole path, both ways. */
export type RouteSignal = {
  /** The weakest hop measured in either direction; null when firmware measured none. */
  level: SignalLevel | null;
  /** Relays on the way there (unknown ones included). */
  relays: number;
  /** Relays on the way back, when the answer says. */
  relaysBack?: number;
  /** Hops firmware could not measure (relays on firmware too old to add themselves). */
  unknownHops: number;
};

/** Reads a traceroute: the weakest hop of the round trip decides the level. */
export function routeSignal(report: RouteReport): RouteSignal {
  const paths = report.back ? [report.towards, report.back] : [report.towards];
  const snrs = paths.flatMap((p) => p.snr).filter((s): s is number => s !== null);
  const unknownHops = paths
    .flatMap((p) => p.relays)
    .filter((n) => n >>> 0 === BROADCAST_ADDR).length;
  return {
    level: snrs.length ? signalLevel(Math.min(...snrs)) : null,
    relays: report.towards.relays.length,
    ...(report.back ? { relaysBack: report.back.relays.length } : {}),
    unknownHops,
  };
}
