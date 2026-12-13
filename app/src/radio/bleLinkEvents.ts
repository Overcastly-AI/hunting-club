import { Emitter, type LinkStatus, type Unsubscribe } from '@huntclub/mesh';

/** Extra link events the app shows to the user; not part of the mesh Transport interface. */
export type BleTransportEvents = {
  fromRadio: Uint8Array;
  status: LinkStatus;
  /** A reconnect is scheduled after a drop. `attempt` starts at 1. */
  reconnecting: { attempt: number; delayMs: number };
  /** The phone and radio disagree about pairing; the user must forget and re-pair. */
  repairNeeded: { reason: 'auth' | 'gatt133' };
};

/**
 * BleTransport's events and link status: the mesh Transport's (fromRadio, status) and the link
 * events the app shows beyond it (reconnecting, repairNeeded).
 */
export class BleLinkEvents extends Emitter<BleTransportEvents> {
  private status: LinkStatus = 'disconnected';

  get linkStatus(): LinkStatus {
    return this.status;
  }

  // ---- Transport ----

  onFromRadio(cb: (bytes: Uint8Array) => void): Unsubscribe {
    return this.on('fromRadio', cb);
  }

  onStatus(cb: (status: LinkStatus) => void): Unsubscribe {
    return this.on('status', cb);
  }

  // ---- Link events beyond the Transport interface ----

  onReconnecting(cb: (e: BleTransportEvents['reconnecting']) => void): Unsubscribe {
    return this.on('reconnecting', cb);
  }

  onRepairNeeded(cb: (e: BleTransportEvents['repairNeeded']) => void): Unsubscribe {
    return this.on('repairNeeded', cb);
  }

  protected setStatus(status: LinkStatus): void {
    if (status === this.status) return;
    this.status = status;
    this.emit('status', status);
  }
}
