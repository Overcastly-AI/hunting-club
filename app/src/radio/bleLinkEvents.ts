import { Emitter, type LinkStatus } from '@huntclub/mesh';

/** Extra link events the app shows to the user; not part of the mesh Transport interface. */
export type BleTransportEvents = {
  fromRadio: Uint8Array;
  status: LinkStatus;
  /** A reconnect is scheduled after a drop. `attempt` starts at 1. */
  reconnecting: { attempt: number; delayMs: number };
  /** The phone and radio disagree about pairing; the user must forget and re-pair. */
  repairNeeded: { reason: 'auth' | 'gatt133' };
};

/** The events told as they happen; `status` goes through setStatus, which drops repeats. */
type NotifiedEvent = Exclude<keyof BleTransportEvents, 'status'>;

/**
 * BleTransport's events and link status: the mesh Transport's (fromRadio, status) and the link
 * events the app shows beyond it (reconnecting, repairNeeded). BleTransport owns one and tells it
 * what happens; listeners subscribe through BleTransport.
 */
export class BleLinkEvents extends Emitter<BleTransportEvents> {
  private status: LinkStatus = 'disconnected';

  get linkStatus(): LinkStatus {
    return this.status;
  }

  /** Tells listeners the link status, only when it changed. */
  setStatus(status: LinkStatus): void {
    if (status === this.status) return;
    this.status = status;
    this.emit('status', status);
  }

  /** Tells listeners of `event` (bytes from the radio, a scheduled reconnect, a re-pair hint). */
  notify<K extends NotifiedEvent>(event: K, payload: BleTransportEvents[K]): void {
    this.emit(event, payload);
  }
}
