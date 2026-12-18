import { MESHTASTIC_BLE } from '@huntclub/mesh';
import BleManager from 'react-native-ble-manager';

type ToRadioWriterDeps = {
  peripheralId: string;
  /** Writes failed in a row, on a link that still says it is up, before it counts as stuck. */
  writeFailureThreshold: number;
  /** The link is up: only failures on a link that says it is up count. */
  isLinkUp: () => boolean;
  /** A write failed (BleTransport notes what kind of failure). */
  onError: (error: unknown) => void;
  /** The writes keep failing while the link says it is up: BleTransport drops it and reconnects. */
  onStuck: () => void;
};

/**
 * BleTransport's toRadio writes, the same on iOS and Android: one ToRadio per write, and a link
 * whose writes keep failing while it says it is up (Android GATT 133, an iOS write that times out)
 * reported stuck, so the radio gets a fresh handshake and the send queue moves (MeshClient retries
 * meanwhile).
 */
export class ToRadioWriter {
  /** Writes failed in a row on this link. */
  private failures = 0;

  constructor(private readonly deps: ToRadioWriterDeps) {}

  /** Writes one ToRadio; rejects with the platform's error when the write fails. */
  async write(toRadio: Uint8Array): Promise<void> {
    try {
      await BleManager.write(
        this.deps.peripheralId,
        MESHTASTIC_BLE.serviceUuid,
        MESHTASTIC_BLE.toRadioUuid,
        Array.from(toRadio),
        // One write must be one ToRadio: never let the library split it.
        MESHTASTIC_BLE.maxToFromRadioSize,
      );
    } catch (error) {
      this.deps.onError(error);
      this.noteFailure();
      throw error;
    }
    this.failures = 0;
  }

  /** The link is up: failures are counted afresh. */
  linkUp(): void {
    this.failures = 0;
  }

  private noteFailure(): void {
    if (!this.deps.isLinkUp()) return;
    this.failures += 1;
    if (this.failures < this.deps.writeFailureThreshold) return;
    this.failures = 0;
    this.deps.onStuck();
  }
}
