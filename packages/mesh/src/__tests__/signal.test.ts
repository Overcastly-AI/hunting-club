import { decodeFromRadio } from '../codec/radio';
import {
  TRACEROUTE_UNKNOWN_SNR,
  decodeRouteReport,
  encodeRouteReport,
  encodeTracerouteRequest,
} from '../codec/traceroute';
import { Mesh } from '../protobufs';
import {
  SIGNAL_THRESHOLDS,
  bleSignalLevel,
  readSignal,
  routeSignal,
  signalLevel,
  signalRoute,
} from '../signal';
import { BROADCAST_ADDR } from '../codec/radio';
import { FRESHNESS_THRESHOLDS_MS, MINUTE_MS, SECOND_MS } from '@huntclub/shared';

// Hand-written wire bytes, so field numbers and types are checked against meshtastic/protobufs
// (mesh.proto) and not just round-tripped through the same library.
const RSSI_MINUS_98 = [0x9e, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01]; // int32 varint
const SNR_MINUS_6_25 = [0x00, 0x00, 0xc8, 0xc0]; // float32 LE
const SNR_4_5 = [0x00, 0x00, 0x90, 0x40];
const VARINT_MINUS_40 = [0xd8, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01];
const VARINT_MINUS_128 = [0x80, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x01];
const len = (tag: number, body: number[]) => [tag, body.length, ...body];

describe('MeshPacket and NodeInfo signal fields on the wire', () => {
  it('reads rx_snr (8), rx_rssi (12), hop_limit (9) and hop_start (15) from a FromRadio packet', () => {
    const packet = [
      ...[0x0d, 0x44, 0x33, 0x22, 0x11], // from = 1 (fixed32) 0x11223344
      ...len(0x22, [0x08, 0x01, 0x12, 0x02, 0x68, 0x69]), // decoded = 4: TEXT_MESSAGE_APP "hi"
      ...[0x35, 0x07, 0x00, 0x00, 0x00], // id = 6 (fixed32)
      ...[0x45, ...SNR_MINUS_6_25], // rx_snr = 8 (float)
      ...[0x48, 0x01], // hop_limit = 9
      ...[0x60, ...RSSI_MINUS_98], // rx_rssi = 12 (optional int32)
      ...[0x78, 0x03], // hop_start = 15
    ];
    const fr = decodeFromRadio(Uint8Array.from(len(0x12, packet))); // FromRadio.packet = 2
    expect(fr?.payloadVariant.case).toBe('packet');
    const p = fr!.payloadVariant.value as Mesh.MeshPacket;
    expect(p.from).toBe(0x11223344);
    expect(p.rxSnr).toBe(-6.25);
    expect(p.rxRssi).toBe(-98);
    expect(p.hopStart - p.hopLimit).toBe(2);
  });

  it('leaves rx_rssi absent when the radio did not send it', () => {
    const fr = decodeFromRadio(Uint8Array.from(len(0x12, [0x45, ...SNR_4_5])));
    const p = fr!.payloadVariant.value as Mesh.MeshPacket;
    expect(p.rxSnr).toBe(4.5);
    expect(p.rxRssi).toBeUndefined();
  });

  it('reads NodeInfo snr (4), last_heard (5) and hops_away (9)', () => {
    const info = [
      ...[0x08, 0x2a], // num = 1: 42
      ...[0x25, ...SNR_4_5], // snr = 4 (float)
      ...[0x2d, 0x10, 0x27, 0x00, 0x00], // last_heard = 5 (fixed32 10000)
      ...[0x48, 0x00], // hops_away = 9 (optional): 0, present
    ];
    const fr = decodeFromRadio(Uint8Array.from(len(0x22, info))); // FromRadio.node_info = 4
    const n = fr!.payloadVariant.value as Mesh.NodeInfo;
    expect(n.snr).toBe(4.5);
    expect(n.lastHeard).toBe(10000);
    expect(n.hopsAway).toBe(0);
  });
});

describe('RouteDiscovery (TRACEROUTE_APP)', () => {
  it('sends an empty request', () => {
    expect(encodeTracerouteRequest()).toEqual(new Uint8Array(0));
  });

  it('reads relays and SNRs (dB × 4) both ways, with unknown hops as null', () => {
    const bytes = [
      ...len(0x0a, [0x78, 0x56, 0x34, 0x12, 0xff, 0xff, 0xff, 0xff]), // route = 1 (packed fixed32)
      ...len(0x12, [0x18, ...VARINT_MINUS_128, ...VARINT_MINUS_40]), // snr_towards = 2: 6, ?, -10
      ...len(0x1a, [0x78, 0x56, 0x34, 0x12]), // route_back = 3
      ...len(0x22, [0x18, ...VARINT_MINUS_40]), // snr_back = 4: 6, -10
    ];
    expect(decodeRouteReport(Uint8Array.from(bytes))).toEqual({
      towards: { relays: [0x12345678, BROADCAST_ADDR], snr: [6, null, -10] },
      back: { relays: [0x12345678], snr: [6, -10] },
    });
  });

  it('has no way back from firmware too old to record one', () => {
    const report = decodeRouteReport(Uint8Array.from(len(0x12, [0x18]))); // snr_towards: 6
    expect(report).toEqual({ towards: { relays: [], snr: [6] } });
  });

  it('round-trips what the fake radio sends, and rejects bad bytes', () => {
    const report = {
      towards: { relays: [7], snr: [2.25, null] },
      back: { relays: [7], snr: [-3, -12.5] },
    };
    expect(decodeRouteReport(encodeRouteReport(report))).toEqual(report);
    expect(decodeRouteReport(Uint8Array.of(0xff, 0xff, 0xff))).toBeUndefined();
    expect(TRACEROUTE_UNKNOWN_SNR).toBe(-128);
  });
});

describe('signalLevel', () => {
  const { snrDb, rssiDbm } = SIGNAL_THRESHOLDS;

  it('is Strong, OK or Weak by SNR at the thresholds', () => {
    expect(signalLevel(10)).toBe('strong');
    expect(signalLevel(snrDb.strong)).toBe('strong');
    expect(signalLevel(snrDb.strong - 0.25)).toBe('ok');
    expect(signalLevel(snrDb.ok)).toBe('ok');
    expect(signalLevel(snrDb.ok - 0.25)).toBe('weak');
    expect(signalLevel(-20)).toBe('weak');
  });

  it('takes the weaker of SNR and RSSI', () => {
    expect(signalLevel(8, -60)).toBe('strong');
    expect(signalLevel(8, rssiDbm.strong)).toBe('strong');
    expect(signalLevel(8, rssiDbm.strong - 1)).toBe('ok');
    expect(signalLevel(8, rssiDbm.ok - 1)).toBe('weak');
    expect(signalLevel(snrDb.ok, -60)).toBe('ok');
  });
});

describe('bleSignalLevel', () => {
  it('is Strong, OK or Weak by a Bluetooth scan RSSI, on the same scale', () => {
    const { bleRssiDbm } = SIGNAL_THRESHOLDS;
    expect(bleSignalLevel(-55)).toBe('strong');
    expect(bleSignalLevel(bleRssiDbm.strong)).toBe('strong');
    expect(bleSignalLevel(bleRssiDbm.strong - 1)).toBe('ok');
    expect(bleSignalLevel(bleRssiDbm.ok)).toBe('ok');
    expect(bleSignalLevel(bleRssiDbm.ok - 1)).toBe('weak');
  });
});

describe('signalRoute', () => {
  it('is direct at 0 hops, relayed above, unknown without hop counts', () => {
    expect(signalRoute(0)).toEqual({ kind: 'direct' });
    expect(signalRoute(2)).toEqual({ kind: 'relayed', relays: 2 });
    expect(signalRoute(undefined)).toEqual({ kind: 'unknown' });
    expect(signalRoute(-1)).toEqual({ kind: 'unknown' });
  });
});

describe('readSignal', () => {
  const NOW = 1_764_100_000_000;
  const secondsAgo = (ms: number) => Math.floor((NOW - ms) / SECOND_MS);

  it('reads a radio heard lately: its level and route', () => {
    expect(
      readSignal({ lastHeard: secondsAgo(30_000), snr: 6, rssi: -80, hopsAway: 0 }, NOW),
    ).toEqual({
      kind: 'heard',
      level: 'strong',
      route: { kind: 'direct' },
    });
    expect(
      readSignal({ lastHeard: secondsAgo(5 * MINUTE_MS), snr: -16, hopsAway: 2 }, NOW),
    ).toEqual({ kind: 'heard', level: 'weak', route: { kind: 'relayed', relays: 2 } });
  });

  it('has no level before an SNR is known', () => {
    expect(readSignal({ lastHeard: secondsAgo(0) }, NOW)).toEqual({
      kind: 'heard',
      level: null,
      route: { kind: 'unknown' },
    });
  });

  it('is quiet from the freshness rule’s faded window on, with how long', () => {
    const stale = FRESHNESS_THRESHOLDS_MS.stale;
    expect(readSignal({ lastHeard: secondsAgo(stale - SECOND_MS), snr: 5 }, NOW).kind).toBe(
      'heard',
    );
    expect(readSignal({ lastHeard: secondsAgo(12 * MINUTE_MS), snr: 5 }, NOW)).toEqual({
      kind: 'quiet',
      ageMs: 12 * MINUTE_MS,
    });
  });

  it('is never heard with no record or no time', () => {
    expect(readSignal(undefined, NOW)).toEqual({ kind: 'never' });
    expect(readSignal({ snr: 5 }, NOW)).toEqual({ kind: 'never' });
  });
});

describe('routeSignal', () => {
  it('takes the weakest measured hop of the round trip', () => {
    expect(
      routeSignal({
        towards: { relays: [7], snr: [8, 2] },
        back: { relays: [7, 9], snr: [-16, 6, 9] },
      }),
    ).toEqual({ level: 'weak', relays: 1, relaysBack: 2, unknownHops: 0 });
  });

  it('counts unknown hops and has no level when none was measured', () => {
    expect(routeSignal({ towards: { relays: [BROADCAST_ADDR], snr: [null, null] } })).toEqual({
      level: null,
      relays: 1,
      unknownHops: 1,
    });
  });

  it('is direct with no relays', () => {
    expect(
      routeSignal({ towards: { relays: [], snr: [7] }, back: { relays: [], snr: [6.5] } }),
    ).toEqual({ level: 'strong', relays: 0, relaysBack: 0, unknownHops: 0 });
  });
});
