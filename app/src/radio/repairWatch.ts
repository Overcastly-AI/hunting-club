import {
  classifyDisconnect,
  classifyError,
  type BleDisconnectInfo,
  type BleFailure,
} from './bleErrors';

type RepairWatchDeps = {
  /** GATT 133s in a row (since the link was last up) before re-pairing is suggested. */
  gatt133Threshold: number;
  /** The phone and radio disagree about pairing: the user must forget and re-pair. */
  repairNeeded: (reason: 'auth' | 'gatt133') => void;
};

/**
 * BleTransport's watch for pairing trouble, the same on iOS and Android: an auth failure asks for a
 * re-pair at once, GATT 133s (Android) once they reach the threshold without the link coming up.
 */
export class RepairWatch {
  private gatt133Count = 0;

  constructor(private readonly deps: RepairWatchDeps) {}

  /** A GATT 133 came since the link was last up (Android then refreshes its GATT cache). */
  get hasGatt133(): boolean {
    return this.gatt133Count > 0;
  }

  /** A react-native-ble-manager call failed. */
  noteError(error: unknown): void {
    this.note(classifyError(error));
  }

  /** The radio's link dropped. */
  noteDisconnect(info: BleDisconnectInfo): void {
    this.note(classifyDisconnect(info));
  }

  /** The link is up: GATT 133s are counted afresh. */
  linkUp(): void {
    this.gatt133Count = 0;
  }

  private note(failure: BleFailure): void {
    if (failure === 'gatt133') {
      this.gatt133Count += 1;
      if (this.gatt133Count === this.deps.gatt133Threshold) this.deps.repairNeeded('gatt133');
    } else if (failure === 'auth') {
      this.deps.repairNeeded('auth');
    }
  }
}
