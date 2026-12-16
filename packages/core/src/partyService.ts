/**
 * Free hunting party lifecycle (docs/SPEC.md "Free vs Club", Milestone 3):
 * create a party, join from a scanned QR link, leave, and keep the member
 * roster from what the radio hears on the party channel.
 *
 * - The QR link is built and parsed by mesh's single join-link codec
 *   (encodeJoinUrl / decodeJoinUrl; app and web forms).
 * - The 3-person cap is enforced by the app: the QR code is hidden when the
 *   party is full, and a phone that joins and finds 3 others already there
 *   refuses (leaves again) with PartyFullError. A radio heard on the channel
 *   once the party is full is never a member: it goes on the `refused` list
 *   and existing members get an `overCapacity` event (a soft limit: a stock
 *   Meshtastic client with the key can still listen).
 * - The roster comes from live packets on the party channel (`heard`:
 *   node info, check-ins, positions, texts), not the radio's node DB, which
 *   may hold radios from before we joined. A member not heard for
 *   PARTY_MEMBER_GONE_MS has gone: the cap leaves it out, and it can be removed.
 * - Leaving moves our radio to a fresh private channel nobody else has, so
 *   positions never fall back to a public channel; at the next connect when
 *   the radio cannot take it at once (partyLeaving.ts).
 */
import {
  base64UrlEncode,
  decodeJoinUrl,
  encodeJoinUrl,
  generatePartyChannelSet,
  type JoinLinkForm,
} from '@huntclub/mesh';
import type { CoreContext } from './context';
import { PartyFullError, canJoinParty, isCurrentMember } from './party';
import { PartyLeaving } from './partyLeaving';
import type { StoredParty } from './partyStore';
import {
  PARTY_ID_BYTES,
  PartyError,
  PartyRestoreError,
  type PartyServiceOptions,
  type PartyView,
} from './partyTypes';

export class PartyService extends PartyLeaving {
  private readonly reportError: (error: PartyRestoreError) => void;
  private settleRestored!: (party: PartyView | null) => void;
  private failRestored!: (error: PartyRestoreError) => void;
  /**
   * The saved party, once restore() has put it back (null: none): what was kept for another party
   * can then be told apart and forgotten (heardIn.ts, the app's party chat). Rejects with a
   * PartyRestoreError when it could not be read: which party this phone was in is then not known,
   * so nothing is forgotten on a guess (the safety keeper and party chat keep what they have).
   */
  readonly restored = new Promise<PartyView | null>((settle, fail) => {
    this.settleRestored = settle;
    this.failRestored = fail;
  });
  constructor(ctx: CoreContext, opts: PartyServiceOptions) {
    super(ctx, opts);
    this.reportError = opts.reportError ?? (() => undefined);
    // Handled for whoever never waits on it; those who do still see the rejection.
    this.restored.catch(() => undefined);
  }

  /**
   * Loads the saved party (app start, and every account switch, which rebuilds this
   * service). A party saved on another channel slot (made inside a club this account no
   * longer has, or before joining one) is moved to this service's slot and saved at once,
   * so it never listens on, or sends to, the old club's slot.
   */
  async restore(): Promise<PartyView | null> {
    let restored: PartyView | null = null;
    let failure: PartyRestoreError | undefined;
    try {
      restored = await this.putBack();
    } catch (error) {
      // Not read (bad JSON, a SQLite error, a Keystore that will not decrypt), or read but not a
      // party it can show: no party, as with none saved; the hunter can start or join one.
      failure = this.reported(new PartyRestoreError('load', error));
      this.party = null;
      this.refused = [];
      this.emit('change', null);
    } finally {
      // Settles however the restore ended: the safety keeper waits on it before it puts our
      // check-in and Ask for a Hand back and keeps saving them.
      if (failure) this.failRestored(failure);
      else this.settleRestored(restored);
    }
    return restored;
  }

  /** The saved party, at this service's slot, as the current one (restore). */
  private async putBack(): Promise<PartyView | null> {
    const saved = await this.store.load();
    // A party we left whose channels our radio may still hold: never current again, and our
    // radio moves off them at the next radio setup (PartyLeaving).
    this.leftBehind = saved?.leaving ? saved : null;
    const party = saved?.leaving ? null : saved;
    if (party && party.channelIndex !== this.partyChannel) {
      party.channelIndex = this.partyChannel;
      // Used at its new slot even when not written: the next save writes it (or the next start).
      await this.store
        .save(party)
        .catch((error: unknown) => this.reported(new PartyRestoreError('save', error)));
    }
    this.party = party;
    this.refused = [];
    const view = this.current;
    this.emit('change', view);
    return view;
  }

  /** Hands a restore failure to the app; a faulty reporter never stops the restore. */
  private reported(error: PartyRestoreError): PartyRestoreError {
    try {
      this.reportError(error);
    } catch {
      // The report is a convenience: the restore goes on without it.
    }
    return error;
  }

  /**
   * The link for the Party QR code, or null when there is no party or it is
   * full (spec: the QR code stops being shown). Inside a club it pins the club's
   * frequency slot (shareable). Contains the channel key.
   */
  qrLink(form: JoinLinkForm = 'app'): string | null {
    if (!this.party || !canJoinParty(this.sizeOf(this.party), this.maxMembers)) return null;
    const { channelSet, target } = decodeJoinUrl(this.party.joinLink);
    return encodeJoinUrl({ channelSet: this.shareable(channelSet), target }, { form });
  }

  /** Starts a new party: a fresh channel with a random 256-bit key, applied to our radio. */
  async create(): Promise<PartyView> {
    return this.exclusive(async () => {
      this.assertCanEnterParty();
      const channelSet = generatePartyChannelSet({ random: this.ctx.random });
      const id = base64UrlEncode(this.ctx.random(PARTY_ID_BYTES));
      await this.provision(channelSet);
      return this.enter({
        id,
        joinLink: encodeJoinUrl({ channelSet, target: { kind: 'party', partyId: id } }),
        role: 'creator',
        joinedAt: this.ctx.now(),
        channelIndex: this.partyChannel,
        members: [],
      });
    });
  }

  /**
   * Joins from a scanned link (huntclub:// or https). Applies the channel to
   * our radio, asks who is there, and refuses with PartyFullError (moving
   * our radio off the channel again) if the party already has the maximum.
   */
  async join(link: string): Promise<PartyView> {
    return this.exclusive(async () => {
      const parsed = decodeJoinUrl(link); // throws mesh's ChannelUrlError on a bad link
      if (parsed.target.kind !== 'party') {
        throw new PartyError('club-link', 'This is a club code: sign in to the club to join');
      }
      if (this.party?.id === parsed.target.partyId) return this.view(this.party);
      this.assertCanEnterParty();
      // In a club, a party on another frequency is never joined (the scan says so first).
      const refusal = this.joinRefusal(link);
      if (refusal) throw refusal;
      await this.provision(parsed.channelSet);
      const view = await this.enter({
        id: parsed.target.partyId,
        joinLink: encodeJoinUrl(parsed),
        role: 'member',
        joinedAt: this.ctx.now(),
        channelIndex: this.partyChannel,
        members: [],
      });
      // Ask everyone on the channel to answer with their node info.
      this.ctx.client.sendNodeInfo({ channel: this.partyChannel, wantResponse: true });
      await this.sleep(this.config.discoveryMs);
      const party = this.party!;
      // Everyone we heard: once the party looked full to us, the rest were refused.
      const others = this.sizeOf(party) - 1 + this.refused.length;
      if (this.maxMembers !== null && !canJoinParty(others, this.maxMembers)) {
        await this.leaveNow({ refused: true });
        throw new PartyFullError(this.maxMembers);
      }
      return this.current ?? view;
    });
  }

  /**
   * Leaves the party and clears the saved party. Our radio moves to a fresh private
   * channel, or, inside a club, keeps just the club's channel: at once when it can, else at the
   * next connect (leavePending).
   */
  async leave(): Promise<void> {
    return this.exclusive(() => this.leaveNow({ refused: false }));
  }

  /**
   * Remove from party: takes a member whose radio has gone quiet (not current: not heard for
   * PARTY_MEMBER_GONE_MS) off the list. Never a current one: removing it on this phone alone would
   * give this phone a cap the others do not share, and its radio, still heard, would be back at
   * once. A removed radio heard again joins again while there is room.
   */
  async remove(node: number): Promise<void> {
    const party = this.party;
    if (!party) throw new PartyError('not-in-party', 'Not in a party');
    const member = party.members.find((m) => m.node === node);
    if (!member) return;
    if (isCurrentMember(member.lastHeard, this.ctx.now())) {
      throw new PartyError('member-still-heard', 'Their radio is still heard in the party');
    }
    party.members = party.members.filter((m) => m !== member);
    this.lastSaved.delete(node);
    await this.store.save(party);
    this.emit('change', this.view(party));
  }

  /**
   * Puts this service's own channels back on the radio: the saved party's (after the
   * club's, in a club), else the club's alone, else a fresh private channel. For a radio
   * that still holds channels this phone must not use (another account's club).
   */
  async reprovision(): Promise<void> {
    return this.exclusive(async () => {
      const party = this.party;
      if (party) {
        // Its channel index already matches this slot (restore()).
        await this.provision(decodeJoinUrl(party.joinLink).channelSet);
        return;
      }
      await this.provisionOwn();
      await this.forgetLeftParty();
    });
  }

  // ---- Internals ----

  private async enter(party: StoredParty): Promise<PartyView> {
    this.party = party;
    this.leftBehind = null; // saving the new party replaces the left one
    this.refused = [];
    await this.store.save(party);
    this.emit('change', this.current);
    return this.view(party);
  }

  /** Not in a party already, and never on the club's primary channel (clubChannelsMissing). */
  private assertCanEnterParty(): void {
    if (this.clubChannelsMissing) {
      throw new PartyError('club-channels-missing', 'Scan the Club QR code before a party');
    }
    if (this.party) throw new PartyError('already-in-party', 'Leave your current party first');
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => this.ctx.timers.setTimeout(resolve, ms));
  }
}
