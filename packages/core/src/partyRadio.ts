/**
 * The party's channels on our radio (PartyService, partyService.ts): a free party on the primary
 * channel, a party inside a club on the secondary next to the club's (CLUB_PARTY_CHANNEL), written
 * read-modify-write (radioChannels.ts) with position sharing as the check-in says.
 */
import {
  ChannelUrlError,
  channelSetAtSlot,
  decodeJoinUrl,
  generatePartyChannelSet,
  type ChannelSet,
  type ProvisioningWrite,
} from '@huntclub/mesh';
import type { ResolvedContext } from './context';
import type { StoredParty } from './partyStore';
import {
  CLUB_PARTY_CHANNEL,
  PartyError,
  SOLO_CHANNEL_NAME,
  type ApplyProfileOptions,
  type PartyServiceOptions,
} from './partyTypes';
import {
  ChannelApplyError,
  applyChannelSet,
  radioHasChannelSet,
  radioProfileWrite,
  radioSlotFor,
} from './radioChannels';

/** What a party's channels are written with; `alone` writes just this set (no club's under it). */
export type ProvisionOptions = ApplyProfileOptions & { alone?: boolean };

/** The channels a saved party's join link carries. */
const channelsOf = (party: StoredParty): ChannelSet => decodeJoinUrl(party.joinLink).channelSet;

export class PartyRadio {
  private clubChannels: ChannelSet | undefined;
  private readonly sharingLocation: () => boolean;
  /** Where our party lives on the radio: primary, or the secondary next to the club's. */
  readonly partyChannel: number;

  constructor(
    private readonly ctx: Pick<ResolvedContext, 'client' | 'random'>,
    opts: Pick<PartyServiceOptions, 'clubChannelSet' | 'sharingLocation'>,
  ) {
    this.clubChannels = opts.clubChannelSet;
    this.sharingLocation = opts.sharingLocation ?? (() => false);
    this.partyChannel = this.clubChannels ? CLUB_PARTY_CHANNEL : 0;
  }

  /** The club's channels (inside a club), else undefined. */
  get clubChannelSet(): ChannelSet | undefined {
    return this.clubChannels;
  }

  /** The hunt profile for `party` (PartyService.applyProfile). */
  applyProfile(party: StoredParty | null, opts: ApplyProfileOptions): Promise<void> {
    if (party) return this.provision(channelsOf(party), opts);
    if (this.clubChannels) return this.provision(this.clubChannels, { ...opts, alone: true });
    return this.provision(null, opts);
  }

  /** What applyProfile would write now for `party` (PartyService.profileWrite). */
  profileWrite(party: StoredParty | null, opts: ApplyProfileOptions): ProvisioningWrite {
    const sharing = { sharingLocation: opts.sharingLocation ?? this.sharingLocation };
    if (party) {
      const under = this.clubChannels;
      return radioProfileWrite(this.ctx.client, channelsOf(party), {
        ...sharing,
        ...(under ? { under } : {}),
      });
    }
    return radioProfileWrite(this.ctx.client, this.clubChannels ?? null, sharing);
  }

  /** The club's channels changed (PartyService.setClubChannelSet). Only inside a club. */
  setClubChannelSet(channelSet: ChannelSet): void {
    if (!this.clubChannels) throw new Error('A party outside a club has no club channels');
    this.clubChannels = channelSet;
  }

  /** Why this phone can't join the party `link` names (PartyService.joinRefusal), or null. */
  joinRefusal(link: string): PartyError | null {
    const club = this.clubChannels;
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
  shareable(channelSet: ChannelSet): ChannelSet {
    const club = this.clubChannels;
    if (!club) return channelSet;
    return channelSetAtSlot(channelSet, radioSlotFor(this.ctx.client, club) ?? 0, club.loraConfig);
  }

  /** True when the radio holds `party`'s channel at our party slot (or there is none). */
  hasParty(party: StoredParty | null): boolean {
    return !party || radioHasChannelSet(this.ctx.client, channelsOf(party), this.partyChannel);
  }

  /** Whether our radio still holds `party`'s channel at the slot it was saved at. */
  holds(party: StoredParty): boolean {
    return radioHasChannelSet(this.ctx.client, channelsOf(party), party.channelIndex);
  }

  /** Party channels go on the radio (after the club's, in a club); `alone` writes just this set. */
  async provision(channelSet: ChannelSet | null, opts: ProvisionOptions = {}): Promise<void> {
    const under = opts.alone || !channelSet ? undefined : this.clubChannels;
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

  /**
   * Puts our own channels on the radio in place of a party's: the club's alone in a club, else a
   * fresh private channel nobody else has, so positions never fall back to a public channel.
   */
  provisionOwn(opts: ApplyProfileOptions = {}): Promise<void> {
    return this.provision(
      this.clubChannels ??
        generatePartyChannelSet({ random: this.ctx.random, name: SOLO_CHANNEL_NAME }),
      { ...opts, alone: true },
    );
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
