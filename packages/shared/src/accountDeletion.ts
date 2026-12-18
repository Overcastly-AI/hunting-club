// Delete account (App Store guideline 5.1.1(v)): every word the web admin and the app say about
// it, the type-to-confirm rule, and the refusal's lines for a club that still needs its admin.
// The club service's side is club-data's account.ts (DELETE /me); free hunters have no account,
// so neither surface offers it to them.
// No runtime import of the API client: the Privacy Policy (the public site) names the action.
import type { SoleAdminClub } from './api/api';
import { APP_NAME, SUPPORT_EMAIL } from './app';
import { APP_LABELS } from './copy/appWords';
import { errorText } from './copy/errorCopy';
import { typedToConfirm } from './typedConfirm';

/** What is typed to confirm (any case; spaces around it ignored). */
export const DELETE_ACCOUNT_WORD = 'DELETE';

/** Whether the confirm field holds DELETE_ACCOUNT_WORD. */
export const deleteAccountConfirmed = (typed: string) => typedToConfirm(typed, DELETE_ACCOUNT_WORD);

/**
 * Where each surface sends an admin to sort out a club first (the page or screen names): Delete
 * account's refusal, and Leave club's and Delete club's (clubLeaving.ts).
 */
export interface SoleAdminPlaces {
  /** Where the plan is canceled (only ever the web admin's Billing page). */
  billing: string;
  /** Where another member is made an admin. */
  members: string;
}

export const ACCOUNT_DELETION = {
  /** The row or menu item, and the confirm button. */
  action: APP_LABELS.deleteAccount,
  /** Under the app's row. */
  hint: 'Removes your club account. Needs signal.',
  title: 'Delete your account?',
  /** What happens, one point each. */
  effects: [
    `Your sign-in, your name in each club's members and the harvests you shared with clubs are removed from the ${APP_NAME} club service.`,
    'Invites you made stop working. A club where you are the only member is deleted too; its billing records stay with Stripe.',
    'Your radio, party, chat, check-in and Ask for a Hand keep working on this phone. They never needed an account.',
    'This cannot be undone. To rejoin a club later, sign in again and scan a new Club QR code.',
  ],
  typeLabel: `Type ${DELETE_ACCOUNT_WORD} to confirm`,
  cancel: 'Keep my account',
  busy: 'Deleting…',
  /** After it is done (the sign-in screen, or the Club tab signed out). */
  done: 'Your account is deleted.',
  /** The app with no signal: the row stays, and says so. */
  needsSignal: 'Deleting your account needs signal. Everything on the radio keeps working.',
  failed: errorText('Could not delete your account.'),
  /** The club service refused (sole_admin): the clubs to sort out first. */
  refusedTitle: 'Your clubs need an admin first',
  refusedIntro: 'You are the only admin of:',
  /** The other way to ask, in the refusal and the confirm step. */
  byEmail: `You can also ask us by email at ${SUPPORT_EMAIL}.`,
} as const;

/**
 * Whether a club keeps its admin's account from being deleted: nobody else runs it, and it would
 * be left with a plan that still bills (`livePlan`) or with members and no admin (`othersStay`).
 * Club-data's account.ts holds the club API to it.
 */
export const clubHoldsAdmin = (club: {
  otherAdmins: number;
  livePlan: boolean;
  othersStay: boolean;
}) => club.otherAdmins === 0 && (club.livePlan || club.othersStay);

/** One club's line in the refusal: what to do about it, with this surface's place names. */
export function soleAdminLine(club: SoleAdminClub, places: SoleAdminPlaces): string {
  return club.livePlan
    ? `${club.name}: its plan is still on. Cancel it on ${places.billing}, or make another member an admin on ${places.members}.`
    : `${club.name}: other members still hunt there. Make one of them an admin on ${places.members}.`;
}
