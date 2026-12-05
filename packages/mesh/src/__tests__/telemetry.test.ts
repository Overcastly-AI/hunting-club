import { decodeFromRadio } from '../codec/radio';
import { decodeDeviceMetrics, encodeDeviceMetrics } from '../codec/telemetry';
import {
  BATTERY_STALE_AFTER_MS,
  POWERED_BATTERY_LEVEL,
  describeBattery,
  readBattery,
} from '../battery';

// Hand-written wire bytes, so field numbers are checked against meshtastic/protobufs
// (telemetry.proto, mesh.proto) and not just round-tripped through the same library.
const deviceMetrics = (...fields: number[]) => [0x12, fields.length, ...fields]; // Telemetry.device_metrics = 2
const BATTERY = 0x08; // DeviceMetrics.battery_level = 1 (varint)
const VOLTAGE_4_2 = [0x15, 0x66, 0x66, 0x86, 0x40]; // DeviceMetrics.voltage = 2 (float 4.2)
const TIME = [0x0d, 0x10, 0x27, 0x00, 0x00]; // Telemetry.time = 1 (fixed32 10000)

describe('decodeDeviceMetrics (TELEMETRY_APP payload)', () => {
  it('reads battery_level and voltage from the device_metrics variant', () => {
    const m = decodeDeviceMetrics(
      Uint8Array.from([...TIME, ...deviceMetrics(BATTERY, 87, ...VOLTAGE_4_2)]),
    );
    expect(m?.batteryLevel).toBe(87);
    expect(m?.voltage).toBeCloseTo(4.2, 5);
  });

  it('keeps 0 and 101 as sent, and leaves an absent battery_level undefined', () => {
    expect(decodeDeviceMetrics(Uint8Array.from(deviceMetrics(BATTERY, 0)))?.batteryLevel).toBe(0);
    expect(decodeDeviceMetrics(Uint8Array.from(deviceMetrics(BATTERY, 101)))?.batteryLevel).toBe(
      POWERED_BATTERY_LEVEL,
    );
    const absent = decodeDeviceMetrics(Uint8Array.from(deviceMetrics(...VOLTAGE_4_2)));
    expect(absent).toBeDefined();
    expect(absent?.batteryLevel).toBeUndefined();
  });

  it('ignores other telemetry variants and bad bytes', () => {
    // Telemetry.environment_metrics = 3, temperature = 1 (float 20.0)
    const env = Uint8Array.from([0x1a, 0x05, 0x0d, 0x00, 0x00, 0xa0, 0x41]);
    expect(decodeDeviceMetrics(env)).toBeUndefined();
    expect(decodeDeviceMetrics(Uint8Array.from([0xff, 0xff, 0xff]))).toBeUndefined();
  });

  it('round-trips through encodeDeviceMetrics', () => {
    expect(decodeDeviceMetrics(encodeDeviceMetrics({ batteryLevel: 42 }))?.batteryLevel).toBe(42);
  });
});

describe('NodeInfo.device_metrics in the config dump', () => {
  // FromRadio.node_info = 4 { NodeInfo.num = 1, NodeInfo.device_metrics = 6 { ... } }
  const nodeInfo = (...metrics: number[]) =>
    Uint8Array.from([0x22, metrics.length + 4, 0x08, 0x07, 0x32, metrics.length, ...metrics]);

  it.each([
    [[BATTERY, 64], 64],
    [[BATTERY, 0], 0],
    [[BATTERY, 101], 101],
    [VOLTAGE_4_2, undefined],
  ])('decodes %j as battery_level %p', (metrics, level) => {
    const fr = decodeFromRadio(nodeInfo(...metrics));
    expect(fr?.payloadVariant.case).toBe('nodeInfo');
    if (fr?.payloadVariant.case !== 'nodeInfo') return;
    expect(fr.payloadVariant.value.num).toBe(7);
    expect(fr.payloadVariant.value.deviceMetrics).toBeDefined();
    expect(fr.payloadVariant.value.deviceMetrics?.batteryLevel).toBe(level);
  });

  it('has no device metrics when the radio sent none', () => {
    const fr = decodeFromRadio(Uint8Array.from([0x22, 0x02, 0x08, 0x07]));
    expect(fr?.payloadVariant.case === 'nodeInfo' && fr.payloadVariant.value.deviceMetrics).toBe(
      undefined,
    );
  });
});

describe('readBattery (firmware conventions)', () => {
  it.each([
    [87, { kind: 'percent', percent: 87 }],
    [100, { kind: 'percent', percent: 100 }],
    [1, { kind: 'percent', percent: 1 }],
    [101, { kind: 'powered' }],
    [0, { kind: 'unknown' }],
    [undefined, { kind: 'unknown' }],
  ])('battery_level %p is %j', (level, reading) => {
    expect(readBattery(level)).toEqual(reading);
  });

  it('adds the age once a reading is stale, never for unknown', () => {
    const now = 1_000_000_000;
    expect(describeBattery(80, now - 60_000, now)).toEqual({ kind: 'percent', percent: 80 });
    expect(describeBattery(80, now - BATTERY_STALE_AFTER_MS, now)).toEqual({
      kind: 'percent',
      percent: 80,
      staleMs: BATTERY_STALE_AFTER_MS,
    });
    expect(describeBattery(101, now - BATTERY_STALE_AFTER_MS, now)).toMatchObject({
      kind: 'powered',
      staleMs: BATTERY_STALE_AFTER_MS,
    });
    expect(describeBattery(0, now - BATTERY_STALE_AFTER_MS, now)).toEqual({ kind: 'unknown' });
    expect(describeBattery(80, undefined, now)).toEqual({ kind: 'percent', percent: 80 });
  });
});
