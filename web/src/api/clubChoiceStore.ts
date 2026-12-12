// The club chosen in the club switcher, kept on this device (local storage) so a new tab or a
// reload opens on it (job A19). Only the account (Cognito sub) and the club's id are kept, never
// a name; the account is kept with it so another account signing in on this browser never
// inherits it (chooseClub drops another account's choice), and sign-out forgets it. Every
// storage call is guarded: without storage the choice lasts for this visit only.
import type { ClubChoice } from '@huntclub/shared';

/** Where the choice is kept. */
export const CLUB_CHOICE_KEY = 'hcm-club-choice';

/** The choice for this visit when storage is blocked (storage, when there is one, is the source). */
let memory: ClubChoice | null = null;

const isChoice = (value: unknown): value is ClubChoice =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as ClubChoice).clubId === 'string' &&
  ['string', 'undefined'].includes(typeof (value as ClubChoice).userId);

/** The choice kept on this device, if any. */
export function readClubChoice(): ClubChoice | null {
  let stored: string | null;
  try {
    stored = localStorage.getItem(CLUB_CHOICE_KEY);
  } catch {
    return memory; // storage blocked
  }
  try {
    const parsed: unknown = stored ? JSON.parse(stored) : null;
    return isChoice(parsed) ? parsed : null;
  } catch {
    return null; // a value that no longer parses: as if none was kept
  }
}

/** Keeps `choice` (null forgets it). */
export function writeClubChoice(choice: ClubChoice | null): void {
  memory = choice;
  try {
    if (choice) localStorage.setItem(CLUB_CHOICE_KEY, JSON.stringify(choice));
    else localStorage.removeItem(CLUB_CHOICE_KEY);
  } catch {
    // Storage blocked: the choice holds for this visit only.
  }
}

/**
 * The club the pages' cached data belongs to (queryCache's keys): the account's chosen club, or
 * '' before one is known. Each club's pages keep their own, so a switch never shows another
 * club's roster, and a club loaded earlier in this tab shows again offline.
 */
export const clubCacheScope = (userId: string): string => {
  const choice = readClubChoice();
  return choice && choice.userId === userId ? choice.clubId : '';
};
