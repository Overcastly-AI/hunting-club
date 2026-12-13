import { MESHTASTIC_BLE } from '@huntclub/mesh';
import BleManager from 'react-native-ble-manager';

type FromRadioDeps = {
  peripheralId: string;
  /** The link is up: reads go on while it is. */
  isLinkUp: () => boolean;
  /** One FromRadio packet read. */
  onBytes: (bytes: Uint8Array) => void;
  /** A read failed (BleTransport notes what kind of failure). */
  onError: (error: unknown) => void;
};

/**
 * BleTransport's fromRadio drain loop: reads until an empty read, and again if a notify arrives
 * mid-drain.
 */
export class FromRadioReader {
  private draining = false;
  private drainAgain = false;

  constructor(private readonly deps: FromRadioDeps) {}

  /** Reads fromRadio until an empty read. Re-runs if a notify arrives mid-drain. */
  async drain(): Promise<void> {
    if (this.draining) {
      this.drainAgain = true;
      return;
    }
    const { peripheralId, isLinkUp } = this.deps;
    this.draining = true;
    try {
      do {
        this.drainAgain = false;
        while (isLinkUp()) {
          const data = await BleManager.read(
            peripheralId,
            MESHTASTIC_BLE.serviceUuid,
            MESHTASTIC_BLE.fromRadioUuid,
          );
          if (data.length === 0) break;
          this.deps.onBytes(Uint8Array.from(data));
        }
      } while (this.drainAgain && isLinkUp());
    } catch (error) {
      // A failed read usually means the link dropped; the disconnect event
      // drives the reconnect. Pairing problems surface here first.
      this.deps.onError(error);
    } finally {
      this.draining = false;
    }
    // The radio signalled more while a read was failing (a notify, or a link that came back
    // during a read on the old one, whose handshake is waiting to be read): read it now rather
    // than at the next notify, which on a quiet mesh may be a long time coming.
    if (this.drainAgain && isLinkUp()) void this.drain();
  }
}
