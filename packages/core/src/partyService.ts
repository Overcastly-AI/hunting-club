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
 *
 * It composes collaborators that each own their state: the party held and its roster
 * (partyRoster.ts), its channels on our radio (partyRadio.ts), a party left whose channels our
 * radio may still hold (partyLeaving.ts), one change at a time (partyChangeLock.ts) and putting the
 * saved party back (partyRestore.ts), wired in partyParts.ts.
 */
import {
  Emitter,
  base64UrlEncode,
  decodeJoinUrl,
  encodeJoinUrl,
  generatePartyChannelSet,
  type ChannelSet,
  type JoinLinkForm,
  type ProvisioningWrite,
  type Unsubscribe,
} from '@huntclub/mesh';
import { CORE_CONFIG, type CoreConfig } from './config';
import { resolveContext, type CoreContext, type ResolvedContext } from './context';
import { NO_PARTY, type PartyOfPacket } from './heardIn';
import { PartyFullError, canJoinParty } from './party';
import { composeParty, partyCap, type PartyParts } from './partyParts';
import type { PartyStore, StoredParty } from './partyStore';
import {
  PARTY_ID_BYTES,
  PartyError,
  type ApplyProfileOptions,
  type PartyServiceEvents,
  type PartyServiceOptions,
  type PartyView,
} from './partyTypes';

export class PartyService extends Emitter<PartyServiceEvents> {
  private readonly ctx: ResolvedContext;
  private readonly store: PartyStore;
  private readonly config: CoreConfig['party'];
  /** null = no cap (parties inside a club). */
  private readonly maxMembers: number | null;
  private readonly clubChannelsMissing: boolean;
  private readonly parts: PartyParts;
  private readonly offHeard: Unsubscribe;
  /**
   * The saved party, once restore() has put it back (null: none): what was kept for another party
   * can then be told apart and forgotten (heardIn.ts, the app's party chat). Rejects with a
   * PartyRestoreError when it could not be read: which party this phone was in is then not known,
   * so nothing is forgotten on a guess (the safety keeper and party chat keep what they have).
   */
  readonly restored: Promise<PartyView | null>;

  constructor(ctx: CoreContext, opts: PartyServiceOptions) {
    super();
    this.ctx = resolveContext(ctx);
    this.store = opts.store;
    this.config = { ...CORE_CONFIG.party, ...opts.config };
    this.maxMembers = partyCap(opts);
    this.clubChannelsMissing = !opts.clubChannelSet && (opts.clubChannelsMissing ?? false);
    this.parts = composeParty(opts, {
      ctx: this.ctx,
      config: this.config,
      emit: (event, payload) => this.emit(event, payload),
    });
    this.restored = this.parts.restorer.restored;
    const { roster } = this.parts;
    this.offHeard = this.ctx.client.on('heard', (e) => roster.heard(e));
  }

  /** The current party, or null. */
  get current(): PartyView | null {
    return this.parts.roster.current;
  }

  /** We left a party, and our radio has not moved off its channels yet (it does at connect). */
  get leavePending(): boolean {
    return this.parts.left.isPending;
  }

  /**
   * The party a packet was heard in: ours when it came on our party's channel, else NO_PARTY (a
   * club's channel, no party, or a direct message, whose channel says nothing about the group).
   */
  readonly partyOf: PartyOfPacket = ({ channel, pkiEncrypted }) => {
    const { roster, radio } = this.parts;
    const party = roster.party;
    return party && !pkiEncrypted && channel === radio.partyChannel ? party.id : NO_PARTY;
  };

  /**
   * Brings the radio to the hunt profile for what this service holds, writing only what differs
   * (nothing when the radio matches): the saved party's channels (after the club's, in a club),
   * else the club's alone, else the channels the radio has. Run at every connect and at check-in
   * and check-out (which only switches the hunt channel's position sharing, with no reboot).
   * Not exclusive: the radio client runs settings changes one at a time. `sharingLocation`
   * overrides what the check-in says (ApplyProfileOptions). First it moves our radio off a party
   * we left whose channels it may still hold (the radio was not linked, or did not take the
   * change, when we left).
   */
  async applyProfile(opts: ApplyProfileOptions = {}): Promise<void> {
    const { left, lock, radio, roster } = this.parts;
    // A create, join or leave under way writes the radio itself.
    if (left.isPending && !lock.isBusy) await lock.run(() => left.moveOff(opts));
    return radio.applyProfile(roster.party, opts);
  }

  /** True when the radio already carries applyProfile's profile. */
  radioMatchesProfile(): boolean {
    return this.profileWrite() === 'none';
  }

  /**
   * What applyProfile (with the same options) would write now: nothing, a lone set_channel for
   * position sharing (no reboot), or a settings transaction (a reboot).
   */
  profileWrite(opts: ApplyProfileOptions = {}): ProvisioningWrite {
    const { left, radio, roster } = this.parts;
    return left.onRadio ? 'reboot' : radio.profileWrite(roster.party, opts);
  }

  /**
   * The club's channels changed (its key was reset): later provisioning writes these. Same
   * club, same slots, so a club party stays the secondary channel. Only inside a club.
   */
  setClubChannelSet(channelSet: ChannelSet): void {
    this.parts.radio.setClubChannelSet(channelSet);
  }

  /**
   * Why this phone can't join the party a scanned code names, said before anything changes on the
   * radio. In a club, our radio stays on the club's frequency (the party goes next to the club's
   * channel), so a party on another one (a free party: its own) could never hear us, nor we it.
   * Null: it may join, or the code is no party's (join says why).
   */
  joinRefusal(link: string): PartyError | null {
    return this.parts.radio.joinRefusal(link);
  }

  /** True when the radio already holds the saved party's channel at its slot (or there is none). */
  radioHasParty(): boolean {
    return this.parts.radio.hasParty(this.parts.roster.party);
  }

  dispose(): void {
    this.offHeard();
  }

  /**
   * Loads the saved party (app start, and every account switch, which rebuilds this
   * service). A party saved on another channel slot (made inside a club this account no
   * longer has, or before joining one) is moved to this service's slot and saved at once,
   * so it never listens on, or sends to, the old club's slot.
   */
  restore(): Promise<PartyView | null> {
    return this.parts.restorer.restore();
  }

  /**
   * The link for the Party QR code, or null when there is no party or it is
   * full (spec: the QR code stops being shown). Inside a club it pins the club's
   * frequency slot (shareable). Contains the channel key.
   */
  qrLink(form: JoinLinkForm = 'app'): string | null {
    const { roster, radio } = this.parts;
    const party = roster.party;
    if (!party || !canJoinParty(roster.sizeOf(party), this.maxMembers)) return null;
    const { channelSet, target } = decodeJoinUrl(party.joinLink);
    return encodeJoinUrl({ channelSet: radio.shareable(channelSet), target }, { form });
  }

  /** Starts a new party: a fresh channel with a random 256-bit key, applied to our radio. */
  async create(): Promise<PartyView> {
    return this.parts.lock.run(async () => {
      this.assertCanEnterParty();
      const channelSet = generatePartyChannelSet({ random: this.ctx.random });
      const id = base64UrlEncode(this.ctx.random(PARTY_ID_BYTES));
      await this.parts.radio.provision(channelSet);
      const joinLink = encodeJoinUrl({ channelSet, target: { kind: 'party', partyId: id } });
      return this.enter(id, joinLink, 'creator');
    });
  }

  /**
   * Joins from a scanned link (huntclub:// or https). Applies the channel to
   * our radio, asks who is there, and refuses with PartyFullError (moving
   * our radio off the channel again) if the party already has the maximum.
   */
  async join(link: string): Promise<PartyView> {
    return this.parts.lock.run(async () => {
      const parsed = decodeJoinUrl(link); // throws mesh's ChannelUrlError on a bad link
      if (parsed.target.kind !== 'party') {
        throw new PartyError('club-link', 'This is a club code: sign in to the club to join');
      }
      const held = this.parts.roster.party;
      if (held?.id === parsed.target.partyId) return this.parts.roster.view(held);
      this.assertCanEnterParty();
      // In a club, a party on another frequency is never joined (the scan says so first).
      const refusal = this.joinRefusal(link);
      if (refusal) throw refusal;
      const { radio, roster } = this.parts;
      await radio.provision(parsed.channelSet);
      const view = await this.enter(parsed.target.partyId, encodeJoinUrl(parsed), 'member');
      // Ask everyone on the channel to answer with their node info.
      this.ctx.client.sendNodeInfo({ channel: radio.partyChannel, wantResponse: true });
      await this.sleep(this.config.discoveryMs);
      // Everyone we heard: once the party looked full to us, the rest were refused.
      const others = roster.sizeOf(roster.party!) - 1 + roster.refusedCount;
      if (this.maxMembers !== null && !canJoinParty(others, this.maxMembers)) {
        await this.parts.left.leave({ refused: true });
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
    return this.parts.lock.run(() => this.parts.left.leave({ refused: false }));
  }

  /**
   * Remove from party: takes a member whose radio has gone quiet (not current: not heard for
   * PARTY_MEMBER_GONE_MS) off the list. Never a current one: removing it on this phone alone would
   * give this phone a cap the others do not share, and its radio, still heard, would be back at
   * once. A removed radio heard again joins again while there is room.
   */
  async remove(node: number): Promise<void> {
    return this.parts.roster.remove(node);
  }

  /**
   * Puts this service's own channels back on the radio: the saved party's (after the
   * club's, in a club), else the club's alone, else a fresh private channel. For a radio
   * that still holds channels this phone must not use (another account's club).
   */
  async reprovision(): Promise<void> {
    return this.parts.lock.run(async () => {
      const party = this.parts.roster.party;
      if (party) {
        // Its channel index already matches this slot (restore()).
        await this.parts.radio.provision(decodeJoinUrl(party.joinLink).channelSet);
        return;
      }
      await this.parts.radio.provisionOwn();
      await this.parts.left.forget();
    });
  }

  // ---- Internals ----

  /** A new party (created or joined), held, saved and said. */
  private async enter(id: string, joinLink: string, role: StoredParty['role']): Promise<PartyView> {
    const { roster, left, radio } = this.parts;
    const joinedAt = this.ctx.now();
    const channelIndex = radio.partyChannel;
    const party: StoredParty = { id, joinLink, role, joinedAt, channelIndex, members: [] };
    roster.hold(party);
    left.replaced(); // saving the new party replaces the left one
    await this.store.save(party);
    this.emit('change', this.current);
    return roster.view(party);
  }

  /** Not in a party already, and never on the club's primary channel (clubChannelsMissing). */
  private assertCanEnterParty(): void {
    if (this.clubChannelsMissing) {
      throw new PartyError('club-channels-missing', 'Scan the Club QR code before a party');
    }
    if (this.parts.roster.party) {
      throw new PartyError('already-in-party', 'Leave your current party first');
    }
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => this.ctx.timers.setTimeout(resolve, ms));
  }
}
