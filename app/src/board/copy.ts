/**
 * The clubhouse board's own words, and its row on the Club tab: open for anyone in a club whose
 * plan is on, locked for a free hunter and while a club's plan is paused (BoardEntryRow).
 */
export const boardCopy = {
  title: 'Clubhouse board',
  /** The Club tab row's second line: what Board mode is for. */
  entryHint: 'Turn this tablet into the sign-in board: everyone out, and open stands',
  /** The locked row, spoken after the title. No purchase in the app: the plan is the club's. */
  locked: 'Locked',
  /** The locked row's second line for a hunter in no club (or one not signed in to theirs). */
  lockedClubPlan:
    'Part of a club plan: a clubhouse tablet that shows who is out and the open stands',
  /** The locked row's second line while the club's plan is paused (the lapse rules). */
  lockedPaused: 'Paused until the club renews',
  /** The board's way out: press and hold, so a bump can't leave it. */
  leave: 'Leave board',
  lockedTitle: 'The clubhouse board is part of a club subscription',
  lockedBody:
    'Ask your club admin to sign this tablet in to the club. Ask for a Hand and overdue alerts still show here.',
} as const;
