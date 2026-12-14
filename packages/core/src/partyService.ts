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
 *   may hold radios from before we joined.
 * - Leaving moves our radio to a fresh private channel nobody else has, so
 *   positions never fall back to a public channel.
 */
import {
  Emitter,
  base64UrlEncode,
  decodeJoinUrl,
  encodeJoinUrl,
  generatePartyChannelSet,
  type ChannelSet,
  type HeardEvent,
  type JoinLinkForm,
  type ProvisioningWrite,
  type Unsubscribe,
} from '@huntclub/mesh';
import { CORE_CONFIG, type CoreConfig } from './config';
import { resolveContext, type CoreContext, type ResolvedContext } from './context';
import { NO_PARTY, type PartyOfPacket } from './heardIn';
import { FREE_PARTY_MAX_MEMBERS, PartyFullError, canJoinParty } from './party';
import type { PartyMember, PartyStore, StoredParty } from './partyStore';
import {
  ChannelApplyError,
  applyChannelSet,
  radioHasChannelSet,
  radioProfileWrite,
} from './radioChannels';

/** Random bytes in a party id (base64url, 8 characters). */
export const PARTY_ID_BYTES = 6;
/** Channel name of the private channel our radio moves to when we leave. */
export const SOLO_CHANNEL_NAME = 'Solo';

export type PartyErrorCode =
  | 'already-in-party'
  | 'not-in-party'
  | 'club-link'
  | 'radio-not-connected'
  | 'radio-rejected'
  | 'region-unset'
  | 'busy'
  /** In a club whose channels this phone doesn't have: the Club QR code must be scanned first. */
  | 'club-channels-missing';

export class PartyError extends Error {
  constructor(
    readonly code: PartyErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'PartyError';
  }
}

export interface PartyMemberView extends PartyMember {
  /** Long name from the radio's node info, when known. */
  name?: string;
  /** DeviceMetrics.battery_level its radio last sent; read it with mesh's describeBattery. */
  batteryLevel?: number;
  /** When that reading arrived (phone clock, ms). */
  batteryAt?: number;
}

export interface PartyView {
  id: string;
  role: StoredParty['role'];
  joinedAt: number;
  /** Other members (not us), never more than the cap allows. */
  members: PartyMemberView[];
  /** People in the party, including us. */
  size: number;
  /** No one else may join (size ≥ the cap): hide the QR code. */
  isFull: boolean;
  /**
   * Radios heard on the party channel after it was full (this session).
   * Not members: rosters and delivery counts leave them out.
   */
  refused: PartyMemberView[];
  /** At least one radio was refused. */
  overCapacity: boolean;
}

export interface PartyServiceEvents {
  change: PartyView | null;
  /** A radio beyond the cap was heard on our party channel. */
  overCapacity: PartyView;
  /**
   * We left party `id` (leave(), or a join refused as full: `refused`). Said at once, before
   * anything is written or our radio leaves the party's channel, so what was heard in the party
   * can be forgotten and a check-in to it ended while the party still hears us (core's
   * SafetyKeeper.leaveGroup).
   */
  left: PartyLeft;
}

/**
 * The phone could not read the saved party (`load`: bad JSON, a SQLite error, a Keystore that will
 * not decrypt, or a damaged party it cannot show) or write back its new slot (`save`), at
 * restore(). Its words never repeat the
 * store's, which could quote the join link (the channel key): only the step and the kind of error.
 */
export class PartyRestoreError extends Error {
  constructor(
    readonly step: 'load' | 'save',
    cause: unknown,
  ) {
    const kind = cause instanceof Error ? cause.name : typeof cause;
    super(`The saved party could not be ${step === 'load' ? 'read' : 'saved'} (${kind})`);
    this.name = 'PartyRestoreError';
  }
}

/** Which party we left, and whether it was a join refused as full (we were never in it). */
export interface PartyLeft {
  id: string;
  refused: boolean;
}

export interface PartyServiceOptions {
  store: PartyStore;
  config?: Partial<CoreConfig['party']>;
  /** Cap for this group; default FREE_PARTY_MAX_MEMBERS (ignored inside a club). */
  maxMembers?: number;
  /**
   * The club this hunter belongs to (its channels, from the Club QR code). Then a
   * party is a SECONDARY channel next to the club's primary, which it never
   * disturbs, and club parties have no size cap (spec "Free vs Club").
   */
  clubChannelSet?: ChannelSet;
  /**
   * In a club, but without its channels (no Club QR code scanned on this phone). A party would
   * then go on the primary channel, where the club's belongs, so starting or joining one is
   * refused (PartyError 'club-channels-missing') until the club's channels arrive.
   */
  clubChannelsMissing?: boolean;
  /** Checked in now (CheckInController.sharingLocation): every radio write shares positions then. */
  sharingLocation?: () => boolean;
  /** Told when restore() could not read or rewrite the saved party (the app's error log). */
  reportError?: (error: PartyRestoreError) => void;
}

/** Radio channel of a party inside a club (index 0 is the club's). */
export const CLUB_PARTY_CHANNEL = 1;

export class PartyService extends Emitter<PartyServiceEvents> {
  private readonly ctx: ResolvedContext;
  private readonly store: PartyStore;
  private readonly config: CoreConfig['party'];
  /** null = no cap (parties inside a club). */
  private readonly maxMembers: number | null;
  private clubChannelSet: ChannelSet | undefined;
  private readonly clubChannelsMissing: boolean;
  /** Where our party lives on the radio: primary, or the secondary next to the club's. */
  private readonly partyChannel: number;
  private party: StoredParty | null = null;
  /** Radios heard after the party was full; reset whenever the party changes. */
  private refused: PartyMember[] = [];
  private readonly lastSaved = new Map<number, number>();
  private readonly offHeard: Unsubscribe;
  private busy = false;
  private readonly sharingLocation: () => boolean;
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
    super();
    this.ctx = resolveContext(ctx);
    this.store = opts.store;
    this.config = { ...CORE_CONFIG.party, ...opts.config };
    this.clubChannelSet = opts.clubChannelSet;
    this.clubChannelsMissing = !opts.clubChannelSet && (opts.clubChannelsMissing ?? false);
    this.sharingLocation = opts.sharingLocation ?? (() => false);
    this.reportError = opts.reportError ?? (() => undefined);
    // Handled for whoever never waits on it; those who do still see the rejection.
    this.restored.catch(() => undefined);
    this.maxMembers = this.clubChannelSet ? null : (opts.maxMembers ?? FREE_PARTY_MAX_MEMBERS);
    this.partyChannel = this.clubChannelSet ? CLUB_PARTY_CHANNEL : 0;
    this.offHeard = this.ctx.client.on('heard', (e) => this.onHeard(e));
  }

  /** The current party, or null. */
  get current(): PartyView | null {
    return this.party && this.view(this.party);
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
    const party = await this.store.load();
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
   * The party a packet was heard in: ours when it came on our party's channel, else NO_PARTY (a
   * club's channel, no party, or a direct message, whose channel says nothing about the group).
   */
  readonly partyOf: PartyOfPacket = ({ channel, pkiEncrypted }) =>
    this.party && !pkiEncrypted && channel === this.partyChannel ? this.party.id : NO_PARTY;

  /**
   * The link for the Party QR code, or null when there is no party or it is
   * full (spec: the QR code stops being shown). Contains the channel key.
   */
  qrLink(form: JoinLinkForm = 'app'): string | null {
    if (!this.party || !canJoinParty(this.sizeOf(this.party), this.maxMembers)) return null;
    return encodeJoinUrl(decodeJoinUrl(this.party.joinLink), { form });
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
      if (
        this.maxMembers !== null &&
        party.members.length + this.refused.length >= this.maxMembers
      ) {
        await this.leaveNow({ refused: true });
        throw new PartyFullError(this.maxMembers);
      }
      return this.current ?? view;
    });
  }

  /**
   * Leaves the party and clears the saved party. Our radio moves to a fresh private
   * channel, or, inside a club, keeps just the club's channel.
   */
  async leave(): Promise<void> {
    return this.exclusive(() => this.leaveNow({ refused: false }));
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
      await this.provision(
        this.clubChannelSet ??
          generatePartyChannelSet({ random: this.ctx.random, name: SOLO_CHANNEL_NAME }),
        { alone: true },
      );
    });
  }

  /**
   * Brings the radio to the hunt profile for what this service holds, writing only what differs
   * (nothing when the radio matches): the saved party's channels (after the club's, in a club),
   * else the club's alone, else the channels the radio has. Run at every connect and at check-in
   * and check-out (which only switches the hunt channel's position sharing, with no reboot).
   * Not exclusive: the radio client runs settings changes one at a time.
   */
  async applyProfile(): Promise<void> {
    const party = this.party;
    if (party) return this.provision(decodeJoinUrl(party.joinLink).channelSet);
    if (this.clubChannelSet) return this.provision(this.clubChannelSet, { alone: true });
    return this.provision(null);
  }

  /** True when the radio already carries applyProfile's profile. */
  radioMatchesProfile(): boolean {
    return this.profileWrite() === 'none';
  }

  /**
   * What applyProfile would write now: nothing, a lone set_channel for position sharing (no
   * reboot), or a settings transaction (a reboot).
   */
  profileWrite(): ProvisioningWrite {
    const party = this.party;
    const sharing = { sharingLocation: this.sharingLocation };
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

  // ---- Internals ----

  private async leaveNow({ refused }: Pick<PartyLeft, 'refused'>): Promise<void> {
    const party = this.party;
    if (!party) throw new PartyError('not-in-party', 'Not in a party');
    this.party = null;
    this.refused = [];
    this.lastSaved.clear();
    this.emit('left', { id: party.id, refused });
    await this.store.clear();
    this.emit('change', null);
    if (this.clubChannelSet) {
      await this.provision(this.clubChannelSet, { alone: true });
      return;
    }
    await this.provision(
      generatePartyChannelSet({ random: this.ctx.random, name: SOLO_CHANNEL_NAME }),
    );
  }

  private async enter(party: StoredParty): Promise<PartyView> {
    this.party = party;
    this.refused = [];
    await this.store.save(party);
    this.emit('change', this.current);
    return this.view(party);
  }

  private onHeard(e: HeardEvent): void {
    const party = this.party;
    if (!party || e.channel !== party.channelIndex || e.from === this.ctx.client.myNodeNum) return;
    // A direct message decrypted with its sender's public key arrives as channel 0 from any
    // radio that knows ours, party or not: it never proves the sender is on the party channel.
    if (e.pkiEncrypted) return;
    const t = this.ctx.now();
    const existing = party.members.find((m) => m.node === e.from);
    if (existing) {
      existing.lastHeard = t;
      const saved = this.lastSaved.get(e.from) ?? 0;
      if (t - saved >= this.config.lastHeardSaveMs) this.persist(e.from, t);
      return;
    }
    const refused = this.refused.find((m) => m.node === e.from);
    if (refused) {
      refused.lastHeard = t;
      return;
    }
    const heard = { node: e.from, firstHeard: t, lastHeard: t };
    if (canJoinParty(this.sizeOf(party), this.maxMembers)) {
      party.members.push(heard);
      this.persist(e.from, t);
      this.emit('change', this.view(party));
      return;
    }
    this.refused.push(heard);
    const view = this.view(party);
    this.emit('change', view);
    this.emit('overCapacity', view);
  }

  private persist(node: number, t: number): void {
    this.lastSaved.set(node, t);
    if (this.party) void this.store.save(this.party);
  }

  /** Party channels go on the radio (after the club's, in a club); `alone` writes just this set. */
  private async provision(
    channelSet: ChannelSet | null,
    opts: { alone?: boolean } = {},
  ): Promise<void> {
    const under = opts.alone || !channelSet ? undefined : this.clubChannelSet;
    try {
      await applyChannelSet(this.ctx.client, channelSet, {
        // Asked at every write: a retry puts on whether we share then.
        sharingLocation: this.sharingLocation,
        ...(under ? { under } : {}),
      });
    } catch (error) {
      if (error instanceof ChannelApplyError) throw new PartyError(error.code, error.message);
      throw error;
    }
  }

  private view(p: StoredParty): PartyView {
    const size = this.sizeOf(p);
    const named = (m: PartyMember): PartyMemberView => {
      const node = this.ctx.client.nodes.get(m.node);
      const name = node?.user?.longName;
      const batteryLevel = node?.deviceMetrics?.batteryLevel;
      return {
        ...m,
        ...(name ? { name } : {}),
        ...(batteryLevel !== undefined ? { batteryLevel } : {}),
        ...(node?.deviceMetricsAt !== undefined ? { batteryAt: node.deviceMetricsAt } : {}),
      };
    };
    return {
      id: p.id,
      role: p.role,
      joinedAt: p.joinedAt,
      members: p.members.map(named),
      size,
      isFull: !canJoinParty(size, this.maxMembers),
      refused: this.refused.map(named),
      overCapacity: this.refused.length > 0,
    };
  }

  private sizeOf(p: StoredParty): number {
    return p.members.length + 1;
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

  /** One lifecycle operation at a time (create/join/leave all reprogram the radio). */
  private async exclusive<T>(fn: () => Promise<T>): Promise<T> {
    if (this.busy) throw new PartyError('busy', 'A party change is already in progress');
    this.busy = true;
    try {
      return await fn();
    } finally {
      this.busy = false;
    }
  }
}
