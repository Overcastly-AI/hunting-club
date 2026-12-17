/**
 * The safety outbox (docs/SPEC.md "Safety"): what our own phone must tell the party about our
 * check-in and Ask for a Hand. Our latest CheckIn (a check-in, an extension, or one renumbered or
 * re-shared while the radio was away), our CheckOut and our HelpEnded are each done on the phone
 * at once and kept here, under a stable message id, until the radio reports it went out. One made
 * while the radio has no node number yet (just relaunched, Reconnect, a permission change, radio
 * off or out of range) goes as soon as it is ready, before anything else (OverdueMonitor flushes
 * it first), and one whose send failed goes again on the next link or on Try again. Core's
 * SafetyKeeper keeps `unsent` on the phone, so a relaunch never drops one.
 *
 * Each message is kept without its sender and goes out from our node as it is then.
 */
import {
  AppMessageType,
  Emitter,
  type CheckIn,
  type CheckOut,
  type DeliveryResult,
  type HelpEnded,
  type SendHandle,
  type Unsubscribe,
} from '@huntclub/mesh';
import type { ResolvedContext } from './context';

/** An app message with no sender yet: it goes out from our node as it is when sent. */
type Unsigned<T> = T extends unknown ? Omit<T, 'sender'> : never;

/** What the outbox keeps until it goes out. */
export type OutboxMessage = Unsigned<CheckIn | CheckOut | HelpEnded>;

/** The message types the outbox keeps (what a kept snapshot may hold). */
export const OUTBOX_TYPES: readonly AppMessageType[] = [
  AppMessageType.CheckIn,
  AppMessageType.CheckOut,
  AppMessageType.HelpEnded,
];

/**
 * Which kept message a new one takes the place of: our latest CheckIn says where we are now (an
 * earlier one waiting is no longer news), as our latest CheckOut does; a HelpEnded per request.
 */
const slotOf = (message: OutboxMessage): string =>
  message.type === AppMessageType.HelpEnded
    ? `${message.type}:${message.ackedId}`
    : String(message.type);

/** A send that got out: the radio took it (acked, or sent with no ack asked). */
const wentOut = (status: DeliveryResult['status']) => status === 'acked' || status === 'sent';

export class SafetyOutbox extends Emitter<{ change: OutboxMessage[] }> {
  /** Kept until each goes out, in the order they were made. */
  private readonly waiting = new Map<string, OutboxMessage>();
  /** Those on their way to the radio now (not sent again by a flush). */
  private readonly sending = new Set<OutboxMessage>();
  /** When each slot's message last went again for a late copy of what it ended (repeat). */
  private readonly repeatedAt = new Map<string, number>();
  private offReady: Unsubscribe | undefined;

  constructor(private readonly ctx: ResolvedContext) {
    super();
  }

  /** What has not gone out yet, oldest first: kept on the phone (SafetyKeeper). */
  get unsent(): OutboxMessage[] {
    return [...this.waiting.values()].map((message) => ({ ...message }));
  }

  /** Our kept message of `type` that has not gone out yet, if any. */
  kept(type: OutboxMessage['type']): OutboxMessage | undefined {
    return [...this.waiting.values()].find((message) => message.type === type);
  }

  /**
   * Keeps `message` until it goes out, in place of the one it supersedes (slotOf), and sends it
   * now when the radio is ready. Returns that send, or null while it waits for the radio. Throws,
   * keeping nothing, only when it can't be encoded.
   */
  put(message: OutboxMessage): SendHandle | null {
    const handle = this.ctx.client.myNodeNum ? this.send(message) : null;
    const slot = slotOf(message);
    this.waiting.delete(slot);
    this.waiting.set(slot, message);
    this.changed();
    if (!handle) this.flushWhenReady();
    return handle;
  }

  /** No longer news: a kept message of `type` not sent yet goes (a CheckIn once checked out). */
  drop(type: OutboxMessage['type']): void {
    const message = this.kept(type);
    if (!message) return;
    this.waiting.delete(slotOf(message));
    this.changed();
  }

  /** Try again: sends our kept `message` now (another copy, same message id), or once ready. */
  resend(message: OutboxMessage): SendHandle | null {
    if (this.ctx.client.myNodeNum) return this.send(message);
    this.flushWhenReady();
    return null;
  }

  /**
   * Someone missed `message`, our CheckOut or HelpEnded: we heard a late copy of what it ended (an
   * overdue alert about that check-in, our ended Ask for a Hand still being relayed). It goes
   * again under its message id (phones that heard it drop the copy), at most once per `everyMs`
   * for its slot however many late copies are heard, to save airtime.
   */
  repeat(message: OutboxMessage, everyMs: number): void {
    const slot = slotOf(message);
    const t = this.ctx.now();
    if (t - (this.repeatedAt.get(slot) ?? Number.NEGATIVE_INFINITY) < everyMs) return;
    this.repeatedAt.set(slot, t);
    this.put(message);
  }

  /**
   * Takes back what was kept before a relaunch or a new radio link (SafetyKeeper); one made here
   * since is newer and wins. Sent now, or once the radio is ready.
   */
  restore(kept: readonly OutboxMessage[]): void {
    for (const message of kept) {
      const slot = slotOf(message);
      if (!this.waiting.has(slot)) this.waiting.set(slot, { ...message });
    }
    this.changed();
    if (this.ctx.client.myNodeNum) this.flush();
    else this.flushWhenReady();
  }

  /**
   * Sends everything kept that is not on its way already. OverdueMonitor calls it first on every
   * new link, so our check-out or "I'm OK" goes before any alert our old "Still out?" would send.
   */
  flush(): void {
    if (!this.ctx.client.myNodeNum) return;
    for (const message of this.waiting.values()) {
      if (this.sending.has(message)) continue;
      try {
        this.send(message);
      } catch {
        // Kept by a build that could encode it and this one can't: it would never go.
        this.waiting.delete(slotOf(message));
        this.changed();
      }
    }
  }

  /** Stops waiting for the radio (these services are going; what is kept stays kept). */
  dispose(): void {
    this.offReady?.();
    this.offReady = undefined;
  }

  /** As announceWhenReady and whenLinked do: everything kept goes once the radio is ready. */
  private flushWhenReady(): void {
    if (this.offReady) return;
    this.offReady = this.ctx.client.once('ready', () => {
      this.offReady = undefined;
      this.flush();
    });
  }

  private send(message: OutboxMessage): SendHandle {
    const { client } = this.ctx;
    const handle = client.sendAppMessage({ ...message, sender: client.myNodeNum });
    this.sending.add(message);
    void handle.result.then(({ status }) => {
      this.sending.delete(message);
      // Failed, timed out or the link went: kept for Try again or the next link.
      if (!wentOut(status) || this.waiting.get(slotOf(message)) !== message) return;
      this.waiting.delete(slotOf(message));
      this.changed();
    });
    return handle;
  }

  private changed(): void {
    this.emit('change', this.unsent);
  }
}
