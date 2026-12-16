/**
 * The free hunting party's public shapes (PartyService, partyService.ts): its view, events,
 * options and errors.
 */
import type { ChannelSet } from '@huntclub/mesh';
import type { CoreConfig } from './config';
import type { PartyMember, PartyStore, StoredParty } from './partyStore';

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
  /** Remove from party is only for a member whose radio has gone quiet (PARTY_MEMBER_GONE_MS). */
  | 'member-still-heard'
  /** In a club whose channels this phone doesn't have: the Club QR code must be scanned first. */
  | 'club-channels-missing'
  /**
   * In a club, a party on another frequency (one started outside the club): the club member
   * starts the party and the friend scans theirs (PartyOnRadio.joinRefusal).
   */
  | 'outside-club';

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
  /**
   * Heard within PARTY_MEMBER_GONE_MS: counts toward the cap and the party's size. A member who
   * has gone stays on the list until heard again (counted again while there is room) or removed.
   */
  isCurrent: boolean;
}

export interface PartyView {
  id: string;
  role: StoredParty['role'];
  joinedAt: number;
  /** Other members (not us): the current ones never more than the cap allows, then any gone. */
  members: PartyMemberView[];
  /** People in the party now, including us: gone members are left out (isCurrent). */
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

/** PartyService.applyProfile's options. */
export interface ApplyProfileOptions {
  /**
   * Whether the radio shares positions after this write, in place of what the check-in says
   * (`sharingLocation`): false takes sharing off every channel (the radio is being forgotten).
   */
  sharingLocation?: boolean;
}

/** Radio channel of a party inside a club (index 0 is the club's). */
export const CLUB_PARTY_CHANNEL = 1;
