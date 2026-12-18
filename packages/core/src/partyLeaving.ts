/**
 * Leaving a party on the radio (PartyService, partyService.ts). The phone leaves at once: the party
 * is forgotten, said ('left') and saved as left (StoredParty.leaving) before our radio is written.
 * When the radio cannot take the change then (not linked, or it did not take the settings), the
 * left party stays saved as `leaving`, also across a restart, and the next radio setup
 * (applyProfile, at every connect) moves the radio off its channels before anything else. Until
 * then the radio may still hold the old party's channels, so it never keeps them for good.
 * Location sharing with the old party stops either way: 'left' ends our check-in to it, and the
 * channels written then share nothing until we check in again.
 */
import type { MeshClient } from '@huntclub/mesh';
import type { PartyRadio } from './partyRadio';
import type { PartyEmit, PartyRoster } from './partyRoster';
import type { PartyStore, StoredParty } from './partyStore';
import { PartyError, type ApplyProfileOptions, type PartyLeft } from './partyTypes';

/** What leaving runs on. */
export interface LeftPartyDeps {
  readonly client: Pick<MeshClient, 'isReady'>;
  readonly store: Pick<PartyStore, 'save' | 'clear'>;
  readonly roster: Pick<PartyRoster, 'party' | 'leave'>;
  readonly radio: Pick<PartyRadio, 'holds' | 'provisionOwn'>;
  /** PartyService's 'left' and 'change'. */
  readonly emit: PartyEmit;
}

/** The party we left whose channels our radio may still hold (saved as `leaving`). */
export class LeftParty {
  private left: StoredParty | null = null;

  constructor(private readonly deps: LeftPartyDeps) {}

  /** We left a party, and our radio has not moved off its channels yet (it does at connect). */
  get isPending(): boolean {
    return this.left !== null;
  }

  /** True when our radio still holds the left party's channels (the next setup reboots it). */
  get onRadio(): boolean {
    return this.left !== null && this.deps.radio.holds(this.left);
  }

  /** The party saved on the phone (restore): left behind when it was saved as `leaving`. */
  restore(saved: StoredParty | null): void {
    this.left = saved?.leaving ? saved : null;
  }

  /** Saving a new party replaces the left one. */
  replaced(): void {
    this.left = null;
  }

  /**
   * Leaves the party held (PartyService.leave, or a join refused as full: `refused`). Our radio then
   * moves to a fresh private channel, or, inside a club, keeps just the club's channel; if it
   * cannot now, the next radio setup does it (isPending).
   */
  async leave({ refused }: Pick<PartyLeft, 'refused'>): Promise<void> {
    const { roster, store, emit } = this.deps;
    const party = roster.party;
    if (!party) throw new PartyError('not-in-party', 'Not in a party');
    roster.leave();
    emit('left', { id: party.id, refused });
    this.left = { ...party, leaving: true };
    await store.save(this.left);
    emit('change', null);
    try {
      await this.moveOff();
    } catch {
      // Left on the phone all the same: the radio moves off the party's channels at the next
      // connect (applyProfile), whose radio setup says if it still does not take the change.
    }
  }

  /** Moves our radio off the channels of the party we left, unless it is linked without them. */
  async moveOff(opts: ApplyProfileOptions = {}): Promise<void> {
    const left = this.left;
    if (!left) return;
    const { client, radio } = this.deps;
    // Not linked: provision says so, and the left party stays saved for the next connect.
    if (!client.isReady || radio.holds(left)) await radio.provisionOwn(opts);
    await this.forget();
  }

  /** The left party is off our radio now: it is forgotten here and on the phone. */
  async forget(): Promise<void> {
    if (!this.left) return;
    this.left = null;
    await this.deps.store.clear();
  }
}
