/**
 * Settings transactions on our radio and the reboot after each commit (MeshClient.ts): which
 * begin...commit run is open, whether a commit's reboot is still to come, and who waits for the
 * radio to settle. The send queue (sendQueue.ts) tells it what it writes; nothing more is written
 * while a reboot is pending.
 */
import type { TimerHandle } from './runtime';
import type { ClientContext } from './meshClientContext';
import { REBOOT_SETTLE_MS } from './meshClientTypes';
import type { Outgoing } from './outgoing';

export interface SettingsTransactionDeps extends Pick<ClientContext, 'timers' | 'log'> {
  /** The client is ready (its handshake is complete). */
  readonly isReady: () => boolean;
  /** The radio takes writes again: the send queue goes on. */
  readonly resume: () => void;
}

export class SettingsTransaction {
  private readonly deps: SettingsTransactionDeps;
  /** The settings transaction whose begin was written and whose commit was not (yet). */
  private open: number | undefined;
  /** A commit was written: the radio is about to reboot. Cleared by the next config dump. */
  private rebootPending = false;
  private rebootTimer?: TimerHandle;
  private settleWaiters: (() => void)[] = [];
  /** The client closed: no radio is coming back, so nobody waits for it any more. */
  private closed = false;

  constructor(deps: SettingsTransactionDeps) {
    this.deps = deps;
  }

  /** The transaction whose begin was written and whose commit was not (yet). */
  get openTxn(): number | undefined {
    return this.open;
  }

  /** A commit was written and the radio has not come back from its reboot. */
  get isRebootPending(): boolean {
    return this.rebootPending;
  }

  /**
   * Resolves once the radio has taken the last settings commit: it rebooted and the link came
   * back with a fresh config dump (or no reboot came within REBOOT_SETTLE_MS), and the client is
   * ready. Immediately when no commit is pending, or once the client has closed.
   */
  settled(): Promise<void> {
    if (this.isSettled) return Promise.resolve();
    return new Promise((resolve) => this.settleWaiters.push(resolve));
  }

  /** `item` is being written: a begin opens its transaction, a commit ends it with a reboot. */
  writing(item: Pick<Outgoing, 'txn' | 'edit'>): void {
    if (item.edit === 'begin') this.open = item.txn;
    if (item.edit !== 'commit') return;
    this.open = undefined;
    this.rebootPending = true;
    this.rebootTimer = this.deps.timers.setTimeout(() => {
      this.rebootTimer = undefined;
      this.deps.log('radio.noReboot');
      if (!this.rebootPending) return;
      this.rebootPending = false;
      this.checkSettled();
      this.deps.resume();
    }, REBOOT_SETTLE_MS);
  }

  /** The radio never got the commit: no reboot is coming. */
  commitFailed(): void {
    this.rebootPending = false;
    this.clearRebootTimer();
    this.checkSettled();
  }

  /** `txn` can't finish (failTxn): the next settings write starts afresh. */
  ended(txn: number): void {
    if (this.open === txn) this.open = undefined;
  }

  /** The link is down: the reboot (if any) is under way. Wait for the next config dump. */
  linkLost(): void {
    this.clearRebootTimer();
  }

  /** A fresh config dump after the link came back: any reboot we waited for is done. */
  configDumped(): void {
    if (this.rebootTimer === undefined) this.rebootPending = false;
    this.checkSettled();
  }

  /** The client is closing: settings changes waiting for the radio, now or later, give up. */
  close(): void {
    this.closed = true;
    this.open = undefined;
    this.clearRebootTimer();
    this.checkSettled();
  }

  private get isSettled(): boolean {
    return this.closed || (this.deps.isReady() && !this.rebootPending);
  }

  private checkSettled(): void {
    if (!this.isSettled) return;
    for (const w of this.settleWaiters.splice(0)) w();
  }

  private clearRebootTimer(): void {
    if (this.rebootTimer !== undefined) this.deps.timers.clearTimeout(this.rebootTimer);
    this.rebootTimer = undefined;
  }
}
