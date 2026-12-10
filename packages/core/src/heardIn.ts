/**
 * Which party something was heard in (docs/SPEC.md "Free vs Club"). A check-in, a check-out or
 * another hunter's Ask for a Hand heard on a party's channel is that party's: it goes from the
 * phone when the hunter is no longer in that party, whether they left it now (core's
 * SafetyKeeper.leaveGroup) or before this app run (left while the app was killed, or with a build
 * that did not forget it: SafetyKeeper's start). Inside a club only what was heard on the party's
 * own channel is the party's; the club's never is.
 */
import type { AppMessageEvent } from '@huntclub/mesh';

import type { PartyView } from './partyService';

/** Heard on no party's channel: a club's, or while in no party. */
export const NO_PARTY = '';

/**
 * Something heard, as far as forgetting it goes: about whom, when this phone heard it (ms, this
 * phone's clock), and the party id it was heard in (NO_PARTY: none). `party` is absent when it was
 * kept by a build that did not note it.
 */
export interface Heard {
  node: number;
  heardAt: number;
  party?: string;
}

/** True for each thing heard that is to be forgotten. */
export type HeardFilter = (heard: Heard) => boolean;

/** The party a packet was heard in (its id), or NO_PARTY (PartyService.partyOf). */
export type PartyOfPacket = (packet: Pick<AppMessageEvent, 'channel' | 'pkiEncrypted'>) => string;

/** Everything heard in party `id`: it was left. */
export const heardInParty =
  (id: string): HeardFilter =>
  (heard) =>
    heard.party === id;

/**
 * Everything heard in a party other than `current` (the one this phone is in, or none): a party
 * left before this app run. Idempotent: what stays is the current party's, and what was heard in
 * no party.
 *
 * Kept by an older build (no `party`): with `wholeBoard` (a free party, whose board is the
 * party's), what was heard before the current party was joined, or all of it with no party now (it
 * was heard in a party since left; the radio left that channel). Inside a club it may be a club
 * member's, so it stays: an Ask for a Hand from the club is never dropped.
 */
export function heardOutsideParty(
  current: Pick<PartyView, 'id' | 'joinedAt'> | null,
  { wholeBoard }: { wholeBoard: boolean },
): HeardFilter {
  return ({ heardAt, party }) => {
    if (party) return party !== current?.id;
    if (!wholeBoard) return false;
    if (current) return heardAt < current.joinedAt;
    return party === undefined;
  };
}
