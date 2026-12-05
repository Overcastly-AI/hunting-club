/**
 * TELEMETRY_APP payloads (meshtastic.Telemetry). The app only reads the
 * device_metrics variant: battery, voltage, airtime and uptime.
 *
 * Stock firmware sends our own node's device metrics to the phone about once
 * a minute while it is connected, and broadcasts them over the mesh every
 * telemetry.device_update_interval (DeviceTelemetryModule::runOnce).
 */
import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { Telemetry } from '../protobufs';

export type DeviceMetrics = Telemetry.DeviceMetrics;

/** DeviceMetrics from a TELEMETRY_APP payload; undefined for other variants or bad bytes. */
export function decodeDeviceMetrics(payload: Uint8Array): DeviceMetrics | undefined {
  let telemetry: Telemetry.Telemetry;
  try {
    telemetry = fromBinary(Telemetry.TelemetrySchema, payload);
  } catch {
    return undefined;
  }
  return telemetry.variant.case === 'deviceMetrics' ? telemetry.variant.value : undefined;
}

/** A TELEMETRY_APP payload carrying device metrics, as the firmware sends it. */
export function encodeDeviceMetrics(
  metrics: MessageInitShape<typeof Telemetry.DeviceMetricsSchema>,
  time = 0,
): Uint8Array {
  return toBinary(
    Telemetry.TelemetrySchema,
    create(Telemetry.TelemetrySchema, {
      time,
      variant: { case: 'deviceMetrics', value: metrics },
    }),
  );
}
