/**
 * The party as this phone holds it (PartyService, partyService.ts): the saved party and its roster,
 * kept from live packets on the party channel (`heard`: node info, check-ins, positions, texts),
 * not the radio's node DB, which may hold radios from before we joined. A radio heard once the
 * party is full is never a member: it goes on the `refused` list and existing members get an
 * `overCapacity` event.
 */
import type { HeardEvent } from '@huntclub/mesh';
import type { CoreConfig } from './config';
import type { ResolvedContext } from './context';
import { canJoinParty, isCurrentMember } from './party';
import type { PartyMember, PartyStore, StoredParty } from './partyStore';
import {
  PartyError,
  type PartyMemberView,
  type PartyServiceEvents,
  type PartyView,
} from './partyTypes';

/** Emits one of PartyService's events. */
export type PartyEmit = <K extends keyof PartyServiceEvents>(
  event: K,
  payload: PartyServiceEvents[K],
) => void;

/** What the roster runs on (PartyService gives it). */
export interface PartyRosterDeps {
  readonly ctx: Pick<ResolvedContext, 'client' | 'now'>;
  readonly store: Pick<PartyStore, 'save'>;
  readonly config: Pick<CoreConfig['party'], 'lastHeardSaveMs'>;
  /** null = no cap (parties inside a club). */
  readonly maxMembers: number | null;
  readonly emit: PartyEmit;
}

export class PartyRoster {
  private saved: StoredParty | null = null;
  /** Radios heard after the party was full; reset whenever the party changes. */
  private refused: PartyMember[] = [];
  /** When each member's last-heard was last saved (ms). */
  private readonly lastSaved = new Map<number, number>();

  constructor(private readonly deps: PartyRosterDeps) {}

  /** The party held (not a copy), or null. */
  get party(): StoredParty | null {
    return this.saved;
  }

  /** The current party, or null. */
  get current(): PartyView | null {
    return this.saved && this.view(this.saved);
  }

  /** How many radios were refused since the party changed. */
  get refusedCount(): number {
    return this.refused.length;
  }

  /** `party` is held now (none: null), with nobody refused yet. */
  hold(party: StoredParty | null): void {
    this.saved = party;
    this.refused = [];
  }

  /** The party is left: forgotten here, with what was refused and saved for it. */
  leave(): void {
    this.hold(null);
    this.lastSaved.clear();
  }

  /** A radio heard on our party channel (MeshClient's `heard`). */
  heard(e: HeardEvent): void {
    const party = this.saved;
    if (!party || e.channel !== party.channelIndex || e.from === this.deps.ctx.client.myNodeNum) {
      return;
    }
    // A direct message decrypted with its sender's public key arrives as channel 0 from any
    // radio that knows ours, party or not: it never proves the sender is on the party channel.
    if (e.pkiEncrypted) return;
    const t = this.deps.ctx.now();
    const member = party.members.find((m) => m.node === e.from);
    if (member && isCurrentMember(member.lastHeard, t)) {
      member.lastHeard = t;
      const saved = this.lastSaved.get(e.from) ?? 0;
      if (t - saved >= this.deps.config.lastHeardSaveMs) this.persist(e.from, t);
      return;
    }
    // New, back after going quiet, or refused before: a member while there is room now. Decided
    // from who is current, never from who was heard first, so every phone gives the same answer.
    if (canJoinParty(this.sizeOf(party), this.deps.maxMembers)) {
      return this.admit(party, e.from, t);
    }
    this.refuse(party, e.from, t);
  }

  /**
   * Takes a member whose radio has gone quiet off the list (PartyService.remove); never a current
   * one.
   */
  async remove(node: number): Promise<void> {
    const party = this.saved;
    if (!party) throw new PartyError('not-in-party', 'Not in a party');
    const member = party.members.find((m) => m.node === node);
    if (!member) return;
    if (isCurrentMember(member.lastHeard, this.deps.ctx.now())) {
      throw new PartyError('member-still-heard', 'Their radio is still heard in the party');
    }
    party.members = party.members.filter((m) => m !== member);
    this.lastSaved.delete(node);
    await this.deps.store.save(party);
    this.deps.emit('change', this.view(party));
  }

  view(p: StoredParty): PartyView {
    const now = this.deps.ctx.now();
    const size = this.sizeOf(p, now);
    const named = (m: PartyMember): PartyMemberView => {
      const node = this.deps.ctx.client.nodes.get(m.node);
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
      isFull: !canJoinParty(size, this.deps.maxMembers),
      refused: this.refused.map(named),
      overCapacity: this.refused.length > 0,
    };
  }

  /**
   * People in the party now, us included: the members heard within PARTY_MEMBER_GONE_MS. The one
   * count for the cap (joining, the QR code, a radio heard), the size and "Delivered to N of M".
   */
  sizeOf(p: StoredParty, now = this.deps.ctx.now()): number {
    return p.members.filter((m) => isCurrentMember(m.lastHeard, now)).length + 1;
  }

  /** `node` heard on the party channel with room for it: a (current) member again, saved. */
  private admit(party: StoredParty, node: number, t: number): void {
    const member = party.members.find((m) => m.node === node);
    const refused = this.refused.find((m) => m.node === node);
    this.refused = this.refused.filter((m) => m !== refused);
    if (member) member.lastHeard = t;
    else party.members.push({ node, firstHeard: refused?.firstHeard ?? t, lastHeard: t });
    this.persist(node, t);
    this.deps.emit('change', this.view(party));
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
    this.deps.emit('change', view);
    this.deps.emit('overCapacity', view);
  }

  private persist(node: number, t: number): void {
    this.lastSaved.set(node, t);
    if (this.saved) void this.deps.store.save(this.saved);
  }
}
