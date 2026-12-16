/**
 * The party as this phone holds it (PartyService, partyService.ts): its roster, kept from live
 * packets on the party channel (`heard`: node info, check-ins, positions, texts), not the radio's
 * node DB, which may hold radios from before we joined; and its channels on the radio. A radio
 * heard once the party is full is never a member: it goes on the `refused` list and existing
 * members get an `overCapacity` event.
 */
import {
  ChannelUrlError,
  Emitter,
  channelSetAtSlot,
  decodeJoinUrl,
  type ChannelSet,
  type HeardEvent,
  type ProvisioningWrite,
  type Unsubscribe,
} from '@huntclub/mesh';
import { CORE_CONFIG, type CoreConfig } from './config';
import { resolveContext, type CoreContext, type ResolvedContext } from './context';
import { NO_PARTY, type PartyOfPacket } from './heardIn';
import { FREE_PARTY_MAX_MEMBERS, canJoinParty, isCurrentMember } from './party';
import type { PartyMember, PartyStore, StoredParty } from './partyStore';
import {
  CLUB_PARTY_CHANNEL,
  PartyError,
  type ApplyProfileOptions,
  type PartyMemberView,
  type PartyServiceEvents,
  type PartyServiceOptions,
  type PartyView,
} from './partyTypes';
import {
  ChannelApplyError,
  applyChannelSet,
  radioHasChannelSet,
  radioProfileWrite,
  radioSlotFor,
} from './radioChannels';

export class PartyOnRadio extends Emitter<PartyServiceEvents> {
  protected readonly ctx: ResolvedContext;
  protected readonly store: PartyStore;
  protected readonly config: CoreConfig['party'];
  /** null = no cap (parties inside a club). */
  protected readonly maxMembers: number | null;
  protected clubChannelSet: ChannelSet | undefined;
  protected readonly clubChannelsMissing: boolean;
  /** Where our party lives on the radio: primary, or the secondary next to the club's. */
  protected readonly partyChannel: number;
  protected party: StoredParty | null = null;
  /** Radios heard after the party was full; reset whenever the party changes. */
  protected refused: PartyMember[] = [];
  protected readonly lastSaved = new Map<number, number>();
  protected readonly offHeard: Unsubscribe;
  protected readonly sharingLocation: () => boolean;

  constructor(ctx: CoreContext, opts: PartyServiceOptions) {
    super();
    this.ctx = resolveContext(ctx);
    this.store = opts.store;
    this.config = { ...CORE_CONFIG.party, ...opts.config };
    this.clubChannelSet = opts.clubChannelSet;
    this.clubChannelsMissing = !opts.clubChannelSet && (opts.clubChannelsMissing ?? false);
    this.sharingLocation = opts.sharingLocation ?? (() => false);
    this.maxMembers = this.clubChannelSet ? null : (opts.maxMembers ?? FREE_PARTY_MAX_MEMBERS);
    this.partyChannel = this.clubChannelSet ? CLUB_PARTY_CHANNEL : 0;
    this.offHeard = this.ctx.client.on('heard', (e) => this.onHeard(e));
  }

  /** The current party, or null. */
  get current(): PartyView | null {
    return this.party && this.view(this.party);
  }

  /**
   * The party a packet was heard in: ours when it came on our party's channel, else NO_PARTY (a
   * club's channel, no party, or a direct message, whose channel says nothing about the group).
   */
  readonly partyOf: PartyOfPacket = ({ channel, pkiEncrypted }) =>
    this.party && !pkiEncrypted && channel === this.partyChannel ? this.party.id : NO_PARTY;

  /**
   * Brings the radio to the hunt profile for what this service holds, writing only what differs
   * (nothing when the radio matches): the saved party's channels (after the club's, in a club),
   * else the club's alone, else the channels the radio has. Run at every connect and at check-in
   * and check-out (which only switches the hunt channel's position sharing, with no reboot).
   * Not exclusive: the radio client runs settings changes one at a time. `sharingLocation`
   * overrides what the check-in says (ApplyProfileOptions).
   */
  async applyProfile(opts: ApplyProfileOptions = {}): Promise<void> {
    const party = this.party;
    if (party) return this.provision(decodeJoinUrl(party.joinLink).channelSet, opts);
    if (this.clubChannelSet) return this.provision(this.clubChannelSet, { ...opts, alone: true });
    return this.provision(null, opts);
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
    const party = this.party;
    const sharing = { sharingLocation: opts.sharingLocation ?? this.sharingLocation };
    if (party) {
      const under = this.clubChannelSet;
      return radioProfileWrite(this.ctx.client, decodeJoinUrl(party.joinLink).channelSet, {
        ...sharing,
        ...(under ? { under } : {}),
      });
    }
    return radioProfileWrite(this.ctx.client, this.clubChannelSet ?? null, sharing);
  }

  /**
   * The club's channels changed (its key was reset): later provisioning writes these. Same
   * club, same slots, so a club party stays the secondary channel. Only inside a club.
   */
  setClubChannelSet(channelSet: ChannelSet): void {
    if (!this.clubChannelSet) throw new Error('A party outside a club has no club channels');
    this.clubChannelSet = channelSet;
  }

  /**
   * Why this phone can't join the party a scanned code names, said before anything changes on the
   * radio. In a club, our radio stays on the club's frequency (the party goes next to the club's
   * channel), so a party on another one (a free party: its own) could never hear us, nor we it.
   * Null: it may join, or the code is no party's (join says why).
   */
  joinRefusal(link: string): PartyError | null {
    const club = this.clubChannelSet;
    const party = club && partyChannelSet(link);
    if (!club || !party) return null;
    const ours = radioSlotFor(this.ctx.client, club);
    const theirs = radioSlotFor(this.ctx.client, party);
    // Not known (a band the slot table doesn't cover): joined as before.
    if (ours === null || theirs === null) return null;
    const samePreset = party.loraConfig?.modemPreset === club.loraConfig?.modemPreset;
    if (ours === theirs && samePreset) return null;
    return new PartyError('outside-club', 'In a club, a party starts from this phone');
  }

  /**
   * The party's channels as its Party QR code carries them. A free party's as they are (its own
   * frequency). A party inside a club on the club's radio settings, pinned to the club's slot, so a
   * friend's radio outside the club joins on the club's frequency (and goes back to its own when
   * it leaves: a new free channel never pins one).
   */
  protected shareable(channelSet: ChannelSet): ChannelSet {
    const club = this.clubChannelSet;
    if (!club) return channelSet;
    return channelSetAtSlot(channelSet, radioSlotFor(this.ctx.client, club) ?? 0, club.loraConfig);
  }

  /** True when the radio already holds the saved party's channel at its slot (or there is none). */
  radioHasParty(): boolean {
    return (
      !this.party ||
      radioHasChannelSet(
        this.ctx.client,
        decodeJoinUrl(this.party.joinLink).channelSet,
        this.partyChannel,
      )
    );
  }

  dispose(): void {
    this.offHeard();
  }

  protected onHeard(e: HeardEvent): void {
    const party = this.party;
    if (!party || e.channel !== party.channelIndex || e.from === this.ctx.client.myNodeNum) return;
    // A direct message decrypted with its sender's public key arrives as channel 0 from any
    // radio that knows ours, party or not: it never proves the sender is on the party channel.
    if (e.pkiEncrypted) return;
    const t = this.ctx.now();
    const member = party.members.find((m) => m.node === e.from);
    if (member && isCurrentMember(member.lastHeard, t)) {
      member.lastHeard = t;
      const saved = this.lastSaved.get(e.from) ?? 0;
      if (t - saved >= this.config.lastHeardSaveMs) this.persist(e.from, t);
      return;
    }
    // New, back after going quiet, or refused before: a member while there is room now. Decided
    // from who is current, never from who was heard first, so every phone gives the same answer.
    if (canJoinParty(this.sizeOf(party), this.maxMembers)) return this.admit(party, e.from, t);
    this.refuse(party, e.from, t);
  }

  /** `node` heard on the party channel with room for it: a (current) member again, saved. */
  private admit(party: StoredParty, node: number, t: number): void {
    const member = party.members.find((m) => m.node === node);
    const refused = this.refused.find((m) => m.node === node);
    this.refused = this.refused.filter((m) => m !== refused);
    if (member) member.lastHeard = t;
    else party.members.push({ node, firstHeard: refused?.firstHeard ?? t, lastHeard: t });
    this.persist(node, t);
    this.emit('change', this.view(party));
  }

  /**
   * `node` heard on the party channel with no room: on the refused list, never a member (a member
   * back after going quiet comes off the list while the party is full). Existing members are told
   * once per radio.
   */
  private refuse(party: StoredParty, node: number, t: number): void {
    const gone = party.members.find((m) => m.node === node);
    const refused = this.refused.find((m) => m.node === node);
    if (refused) refused.lastHeard = t;
    if (gone) {
      party.members = party.members.filter((m) => m !== gone);
      this.persist(node, t);
    }
    if (refused && !gone) return;
    if (!refused) this.refused.push({ node, firstHeard: gone?.firstHeard ?? t, lastHeard: t });
    const view = this.view(party);
    this.emit('change', view);
    this.emit('overCapacity', view);
  }

  protected persist(node: number, t: number): void {
    this.lastSaved.set(node, t);
    if (this.party) void this.store.save(this.party);
  }

  /** Party channels go on the radio (after the club's, in a club); `alone` writes just this set. */
  protected async provision(
    channelSet: ChannelSet | null,
    opts: ApplyProfileOptions & { alone?: boolean } = {},
  ): Promise<void> {
    const under = opts.alone || !channelSet ? undefined : this.clubChannelSet;
    try {
      await applyChannelSet(this.ctx.client, channelSet, {
        // Asked at every write: a retry puts on whether we share then.
        sharingLocation: opts.sharingLocation ?? this.sharingLocation,
        ...(under ? { under } : {}),
      });
    } catch (error) {
      if (error instanceof ChannelApplyError) throw new PartyError(error.code, error.message);
      throw error;
    }
  }

  protected view(p: StoredParty): PartyView {
    const now = this.ctx.now();
    const size = this.sizeOf(p, now);
    const named = (m: PartyMember): PartyMemberView => {
      const node = this.ctx.client.nodes.get(m.node);
      const name = node?.user?.longName;
      const batteryLevel = node?.deviceMetrics?.batteryLevel;
      return {
        ...m,
        ...(name ? { name } : {}),
        ...(batteryLevel !== undefined ? { batteryLevel } : {}),
        ...(node?.deviceMetricsAt !== undefined ? { batteryAt: node.deviceMetricsAt } : {}),
        isCurrent: isCurrentMember(m.lastHeard, now),
      };
    };
    // Current members first (as heard), then those gone.
    const members = p.members.map(named).sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
    return {
      id: p.id,
      role: p.role,
      joinedAt: p.joinedAt,
      members,
      size,
      isFull: !canJoinParty(size, this.maxMembers),
      refused: this.refused.map(named),
      overCapacity: this.refused.length > 0,
    };
  }

  /**
   * People in the party now, us included: the members heard within PARTY_MEMBER_GONE_MS. The one
   * count for the cap (joining, the QR code, a radio heard), the size and "Delivered to N of M".
   */
  protected sizeOf(p: StoredParty, now = this.ctx.now()): number {
    return p.members.filter((m) => isCurrentMember(m.lastHeard, now)).length + 1;
  }
}

/** The channels of the party a code names; undefined for a club's code or one that isn't ours. */
function partyChannelSet(link: string): ChannelSet | undefined {
  try {
    const parsed = decodeJoinUrl(link);
    return parsed.target.kind === 'party' ? parsed.channelSet : undefined;
  } catch (error) {
    // Not a code from the app: join refuses it with its own reason.
    if (error instanceof ChannelUrlError) return undefined;
    throw error;
  }
}
