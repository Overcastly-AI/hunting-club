/**
 * FakeAir: an in-memory "air" shared by several FakeRadios (FakeTransport.ts), so two clients can
 * text each other. It only delivers to radios with a matching channel (name + key) and can inject
 * duplicate rebroadcasts, the way relays do.
 */
import type { AirResult, AirPacket } from './fakeRadioTypes';
import type { FakeRadio } from './FakeTransport';
import type { FakeRadioState } from './fakeRadioState';

export interface FakeAirOptions {
  /** Extra copies of every packet each receiver gets, as if relays rebroadcast it. Default 0. */
  duplicates?: number;
  /**
   * Radios start out knowing each other's node info (default true). False: they learn it only
   * from NodeInfo packets on the air, as real radios do.
   */
  introduce?: boolean;
}

/** In-memory shared radio channel for several FakeRadios. */
export class FakeAir {
  readonly radios = new Set<FakeRadio>();
  /** Every transmission, in order (for assertions and replays). */
  readonly log: AirPacket[] = [];
  duplicates: number;
  readonly introduce: boolean;

  constructor(opts: FakeAirOptions = {}) {
    this.duplicates = opts.duplicates ?? 0;
    this.introduce = opts.introduce ?? true;
  }

  /** Puts a radio on the air; radios learn each other's node info. */
  attach(...radios: FakeRadio[]): this {
    for (const r of radios) {
      r.air = this;
      for (const other of this.introduce ? this.radios : []) {
        other.knownNodes.set(r.nodeNum, r.user);
        r.knownNodes.set(other.nodeNum, other.user);
      }
      this.radios.add(r);
    }
    return this;
  }

  /** Returns the radios that could decrypt it, and the replies of those it was addressed to. */
  transmit(sender: FakeRadioState, p: AirPacket): AirResult {
    this.log.push(p);
    return this.deliver(sender, p, 1 + this.duplicates);
  }

  /**
   * Re-delivers a logged transmission, as if a relay rebroadcast it again
   * (same from + packet id, one hop fewer). Default: the last one.
   */
  rebroadcast(index = this.log.length - 1, copies = 1): number[] {
    const p = this.log[index];
    if (!p) throw new Error('FakeAir: nothing to rebroadcast');
    const sender = [...this.radios].find((r) => r.nodeNum === p.from);
    return this.deliver(sender, p, copies, 1).heard;
  }

  private deliver(
    sender: FakeRadioState | undefined,
    p: AirPacket,
    copies: number,
    firstHop = 0,
  ): AirResult {
    const result: AirResult = { heard: [], replies: new Map() };
    // Stock firmware sends nothing without a region, tx_enabled and a primary channel.
    if (sender && !sender.canTransmit) return result;
    for (const r of this.radios) {
      if (r === sender) continue;
      // Another region, modem or frequency slot: the packet never reaches this radio.
      if (sender && r.airSlot !== sender.airSlot) continue;
      let ok = false;
      for (let c = 0; c < copies; c++) {
        const rx = r.receiveFromAir(p, Math.max(0, p.hopStart - firstHop - c));
        ok = rx.heard || ok;
        if (rx.reply && !result.replies.has(r.nodeNum)) result.replies.set(r.nodeNum, rx.reply);
      }
      if (ok) result.heard.push(r.nodeNum);
    }
    return result;
  }
}
