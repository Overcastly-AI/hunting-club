// Leave club (anyone on the roster) and Delete club (its admins): every word the web admin's Club
// settings and the app's Club settings screen say about them, and the two rules said before the
// club API is asked, which holds the same ones (club-data members.ts removeMember, clubs.ts
// deleteClub): a club keeps an admin while anyone else is in it, and a plan that still bills is
// canceled before its club goes. Both need signal; nothing about them is on the radio.
import type { SoleAdminPlaces } from '../accountDeletion';
import { ClubApiRequestError } from '../api/apiClient';
import { APP_NAME } from '../app';
import { isActiveMembership, type Member } from './club';
import { isEntitledStatus, type SubscriptionStatus } from '../enums';
import { errorText } from '../copy/errorCopy';

/**
 * Why someone can't leave: they are the club's only admin and others are still in it
 * (`soleAdmin`: make one of them an admin first, or delete the club), or nobody else is
 * (`alone`: delete the club instead). Expired guest passes are nobody.
 */
export type LeaveClubBlock = 'soleAdmin' | 'alone';

/** Why `userId` can't leave the club with this roster; null when they can. */
export function leaveClubBlock(
  roster: readonly Pick<Member, 'userId' | 'role' | 'expiresAt'>[],
  userId: string,
  now: Date,
): LeaveClubBlock | null {
  const active = roster.filter((m) => isActiveMembership(m, now));
  const me = active.find((m) => m.userId === userId);
  if (me?.role !== 'admin') return null;
  const others = active.filter((m) => m.userId !== userId);
  if (others.some((m) => m.role === 'admin')) return null;
  return others.length > 0 ? 'soleAdmin' : 'alone';
}

/**
 * Whether the club's plan keeps it from being deleted: trialing, active or past due, it still
 * bills until canceled on Billing (Stripe is never canceled by a delete).
 */
export const planKeepsClub = (subscription: { status: SubscriptionStatus } | null | undefined) =>
  subscription != null && isEntitledStatus(subscription.status);

/** Why the club service refused to let someone leave or delete: a rule above, in its own words. */
export type ClubEndRefusal = LeaveClubBlock | 'planOn';

/** The club API's refusal as one of those (sole_admin, last_admin, plan_active), else null. */
export function clubEndRefusal(error: unknown): ClubEndRefusal | null {
  if (!(error instanceof ClubApiRequestError)) return null;
  if (error.code === 'sole_admin') return 'soleAdmin';
  if (error.code === 'last_admin') return 'alone';
  if (error.code === 'plan_active') return 'planOn';
  return null;
}

/** What a refusal says, with this surface's place names (Members, Billing). */
export function clubEndRefusalWords(refusal: ClubEndRefusal, places: SoleAdminPlaces) {
  switch (refusal) {
    case 'soleAdmin':
      return {
        title: 'The club needs another admin first',
        line: `You are the club’s only admin. Make another member an admin on ${places.members}, then leave. Or delete the club.`,
      };
    case 'alone':
      return {
        title: 'You are the only one in the club',
        line: 'Nobody else is a member, so there is no club to leave behind. Delete the club instead.',
      };
    case 'planOn':
      return {
        title: 'Cancel the plan first',
        line: `The club’s plan is still on, so it still bills. Cancel it on ${places.billing}, then delete the club.`,
      };
  }
}

export const LEAVE_CLUB = {
  /** The button or row, and the confirm button. */
  action: 'Leave club',
  hint: 'Takes you out of the club’s members. Needs signal.',
  title: (club: string) => `Leave ${club}?`,
  /** What happens, one point each. */
  effects: [
    'You are no longer one of the club’s members, and stop getting its map, stands and zones.',
    'Harvests you shared stay in the club’s records.',
    'Your radio, party, chat, check-in and Ask for a Hand keep working on this phone.',
    'To come back, scan a new Club QR code from a club admin.',
  ],
  cancel: 'Stay in the club',
  busy: 'Leaving…',
  done: (club: string) => `You left ${club}.`,
  /** No signal: said where the step was asked, which stays open. */
  needsSignal: 'Leaving the club needs signal. Everything on the radio keeps working.',
  failed: errorText('Could not leave the club.'),
} as const;

export const DELETE_CLUB = {
  /** The button or row, and the confirm button. */
  action: 'Delete club',
  hint: 'Removes the club and everything it keeps. Needs signal.',
  title: (club: string) => `Delete ${club}?`,
  /** What happens, one point each. */
  effects: [
    `The club’s members, properties, zones, stands, map packs, shared harvests and invites are removed from the ${APP_NAME} club service.`,
    'Every member is taken out of the club, and invites stop working.',
    'Radios, parties, chat, check-in and Ask for a Hand keep working on every phone. They never needed the club service.',
    'This cannot be undone.',
  ],
  /** The club's name is what is typed (typedToConfirm). */
  typeLabel: (club: string) => `Type the club name, ${club}, to confirm`,
  cancel: 'Keep the club',
  busy: 'Deleting…',
  done: (club: string) => `${club} is deleted.`,
  /** No signal: said where the step was asked, which stays open. */
  needsSignal: 'Deleting the club needs signal. Everything on the radio keeps working.',
  failed: errorText('Could not delete the club.'),
} as const;
