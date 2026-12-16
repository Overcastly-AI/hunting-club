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
import { decodeJoinUrl, generatePartyChannelSet, type ProvisioningWrite } from '@huntclub/mesh';
import { PartyOnRadio } from './partyOnRadio';
import type { StoredParty } from './partyStore';
import {
  PartyError,
  SOLO_CHANNEL_NAME,
  type ApplyProfileOptions,
  type PartyLeft,
} from './partyTypes';
import { radioHasChannelSet } from './radioChannels';

export class PartyLeaving extends PartyOnRadio {
  /** A create, join, leave or move off a left party is reprogramming the radio. */
  protected busy = false;
  /** The party we left whose channels our radio may still hold (saved as `leaving`), or null. */
  protected leftBehind: StoredParty | null = null;

  /** We left a party, and our radio has not moved off its channels yet (it does at connect). */
  get leavePending(): boolean {
    return this.leftBehind !== null;
  }

  /**
   * As PartyOnRadio's, after moving our radio off a party we left whose channels it may still
   * hold (the radio was not linked, or did not take the change, when we left).
   */
  override async applyProfile(opts: ApplyProfileOptions = {}): Promise<void> {
    // A create, join or leave under way writes the radio itself.
    if (this.leftBehind && !this.busy) {
      await this.exclusive(() => this.moveOffLeftParty(opts));
    }
    return super.applyProfile(opts);
  }

  override profileWrite(opts: ApplyProfileOptions = {}): ProvisioningWrite {
    const left = this.leftBehind;
    return left && this.radioHolds(left) ? 'reboot' : super.profileWrite(opts);
  }

  /**
   * Leaves the party. Our radio then moves to a fresh private channel, or, inside a club, keeps
   * just the club's channel; if it cannot now, the next radio setup does it (leavePending).
   */
  protected async leaveNow({ refused }: Pick<PartyLeft, 'refused'>): Promise<void> {
    const party = this.party;
    if (!party) throw new PartyError('not-in-party', 'Not in a party');
    this.party = null;
    this.refused = [];
    this.lastSaved.clear();
    this.emit('left', { id: party.id, refused });
    this.leftBehind = { ...party, leaving: true };
    await this.store.save(this.leftBehind);
    this.emit('change', null);
    try {
      await this.moveOffLeftParty();
    } catch {
      // Left on the phone all the same: the radio moves off the party's channels at the next
      // connect (applyProfile), whose radio setup says if it still does not take the change.
    }
  }

  /**
   * Puts our own channels on the radio in place of a party's: the club's alone in a club, else a
   * fresh private channel nobody else has, so positions never fall back to a public channel.
   */
  protected provisionOwn(opts: ApplyProfileOptions = {}): Promise<void> {
    return this.provision(
      this.clubChannelSet ??
        generatePartyChannelSet({ random: this.ctx.random, name: SOLO_CHANNEL_NAME }),
      { ...opts, alone: true },
    );
  }

  /** The left party is off our radio now: it is forgotten here and on the phone. */
  protected async forgetLeftParty(): Promise<void> {
    if (!this.leftBehind) return;
    this.leftBehind = null;
    await this.store.clear();
  }

  /** One lifecycle operation at a time (create/join/leave all reprogram the radio). */
  protected async exclusive<T>(fn: () => Promise<T>): Promise<T> {
    if (this.busy) throw new PartyError('busy', 'A party change is already in progress');
    this.busy = true;
    try {
      return await fn();
    } finally {
      this.busy = false;
    }
  }

  /** Moves our radio off the channels of the party we left, unless it is linked without them. */
  private async moveOffLeftParty(opts: ApplyProfileOptions = {}): Promise<void> {
    const left = this.leftBehind;
    if (!left) return;
    // Not linked: provision says so, and the left party stays saved for the next connect.
    if (!this.ctx.client.isReady || this.radioHolds(left)) await this.provisionOwn(opts);
    await this.forgetLeftParty();
  }

  /** Whether our radio still holds `party`'s channel at its slot. */
  private radioHolds(party: StoredParty): boolean {
    return radioHasChannelSet(
      this.ctx.client,
      decodeJoinUrl(party.joinLink).channelSet,
      party.channelIndex,
    );
  }
}
