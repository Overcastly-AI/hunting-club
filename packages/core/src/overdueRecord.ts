/**
 * What OverdueMonitor (overdue.ts) remembers about each deadline: raised here as overdue (said
 * once, in 'overdue') and alerted on the air (by any phone: never sent again). Keys are
 * overdueKeys.ts's.
 */
import type { OverdueEvent } from './overdueRules';
import { keyOf } from './overdueKeys';

export class OverdueRecord {
  /** "subject:deadline" already raised as overdue. */
  private readonly raised = new Set<string>();
  /** "subject:deadline" some phone already sent an OverdueAlert for. */
  private readonly alerted = new Set<string>();

  /** `overdue` says a deadline raised (OverdueMonitor's 'overdue' event). */
  constructor(private readonly overdue: (event: OverdueEvent) => void) {}

  /** The deadlines alerted, oldest first. */
  get alertedKeys(): string[] {
    return [...this.alerted];
  }

  isRaised(key: string): boolean {
    return this.raised.has(key);
  }

  /** Raised or alerted already. */
  isHandled(key: string): boolean {
    return this.raised.has(key) || this.alerted.has(key);
  }

  /** Notes `key` as raised, without saying it. */
  markRaised(key: string): void {
    this.raised.add(key);
  }

  /** Notes `key` as alerted; false when it already was. */
  markAlerted(key: string): boolean {
    if (this.alerted.has(key)) return false;
    this.alerted.add(key);
    return true;
  }

  /** Says `subject` overdue at `at`, once per deadline `key`. */
  raise(
    subject: number,
    checkInId: number,
    at: number,
    self: boolean,
    source: OverdueEvent['source'],
    key = keyOf(subject, at),
  ): void {
    if (this.raised.has(key)) return;
    this.raised.add(key);
    this.overdue({ subject, self, checkInId, overdueAt: at, source });
  }

  /** Forgets the deadlines `which` picks; true when an alerted one went. */
  forget(which: (key: string) => boolean): boolean {
    for (const key of this.raised) if (which(key)) this.raised.delete(key);
    const before = this.alerted.size;
    for (const key of this.alerted) if (which(key)) this.alerted.delete(key);
    return this.alerted.size !== before;
  }
}
