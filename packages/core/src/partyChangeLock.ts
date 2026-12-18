/** One party change at a time (PartyService, partyService.ts). */
import { PartyError } from './partyTypes';

/** One party change at a time (create, join, leave and moving off a left party reprogram the radio). */
export class PartyChangeLock {
  private busy = false;

  /** A change is reprogramming the radio. */
  get isBusy(): boolean {
    return this.busy;
  }

  /** Runs `fn` as the one change; refuses while another runs. */
  async run<T>(fn: () => Promise<T>): Promise<T> {
    if (this.busy) throw new PartyError('busy', 'A party change is already in progress');
    this.busy = true;
    try {
      return await fn();
    } finally {
      this.busy = false;
    }
  }
}
