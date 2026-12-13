import { CORE_CONFIG, helpRetryDelay } from '@huntclub/core';
import type { MeshClient, Owner, TimerHandle, Timers } from '@huntclub/mesh';

/**
 * Writes the hunter's name and initials to one link's radio (Meshtastic owner) until the radio
 * takes it, the same on iOS and Android. A write the radio did not take (a part failed or timed
 * out) or that rejected (the link went mid-write) is tried again on the settings-write retry
 * schedule (CORE_CONFIG.sharingRetry), never left unhandled. Only the latest owner asked for is
 * written; stop() ends the retries with the link.
 */
export class OwnerWriter {
  private wanted: Owner | null = null;
  private failures = 0;
  private timer?: TimerHandle;

  constructor(
    private readonly client: MeshClient,
    /** The radio took it. */
    private readonly onApplied: () => void,
    private readonly timers: Timers,
  ) {}

  write(owner: Owner): void {
    this.stop();
    this.wanted = owner;
    void this.attempt(owner);
  }

  stop(): void {
    this.wanted = null;
    this.failures = 0;
    if (this.timer !== undefined) this.timers.clearTimeout(this.timer);
    this.timer = undefined;
  }

  private async attempt(owner: Owner): Promise<void> {
    const applied = await this.client.setOwner(owner).then(
      (result) => result.failed === undefined,
      () => false,
    );
    // A newer name was asked for, or the link ended, meanwhile: this one no longer matters.
    if (this.wanted !== owner) return;
    if (applied) {
      this.wanted = null;
      this.failures = 0;
      this.onApplied();
      return;
    }
    this.failures += 1;
    this.timer = this.timers.setTimeout(
      // Cleared by stop() and by a newer write(), so it only fires for the owner still wanted.
      () => {
        this.timer = undefined;
        void this.attempt(owner);
      },
      helpRetryDelay(this.failures, CORE_CONFIG.sharingRetry),
    );
  }
}
