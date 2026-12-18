import { MESHTASTIC_BLE, type Unsubscribe } from '@huntclub/mesh';
import BleManager, {
  type BleDisconnectPeripheralEvent,
  type BleState,
} from 'react-native-ble-manager';

import { sameUuid } from './bleManager';

type RadioWatchHandlers = {
  /** The radio notified fromNum: it has FromRadio packets to read. */
  fromNum: () => void;
  /** The radio's link dropped (with the platform's reason). */
  disconnected: (e: BleDisconnectPeripheralEvent) => void;
  /** Bluetooth on the phone changed state (any radio's watch hears it). */
  bluetoothState: (state: BleState) => void;
};

/**
 * BleTransport's native events from react-native-ble-manager, narrowed to one radio: its fromNum
 * notifies and its drops, and the phone's Bluetooth state. Listens between start() and stop().
 */
export class RadioWatch {
  private off: Unsubscribe | undefined;

  constructor(
    private readonly peripheralId: string,
    private readonly handlers: RadioWatchHandlers,
  ) {}

  /** Starts listening (once, however often it is called). */
  start(): void {
    this.off ??= this.listen();
  }

  stop(): void {
    this.off?.();
    this.off = undefined;
  }

  private listen(): Unsubscribe {
    const { peripheralId, handlers } = this;
    const subscriptions = [
      BleManager.onDidUpdateValueForCharacteristic((e) => {
        if (
          e.peripheral === peripheralId &&
          sameUuid(e.characteristic, MESHTASTIC_BLE.fromNumUuid)
        ) {
          handlers.fromNum();
        }
      }),
      BleManager.onDisconnectPeripheral((e) => {
        if (e.peripheral === peripheralId) handlers.disconnected(e);
      }),
      BleManager.onDidUpdateState((e) => handlers.bluetoothState(e.state)),
    ];
    return () => subscriptions.forEach((s) => s.remove());
  }
}
