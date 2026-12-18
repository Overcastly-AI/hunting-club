// The beta list forms the pages have halfway down or at the end, each with its own name for a
// screen reader, its own ids and its preset "I am a". Plain TypeScript, so the job tests
// (e2e/site/P04, P07) read the same names the pages draw.
import type { WaitlistRole } from '@huntclub/shared/siteForms';

/**
 * The club early access forms, "Club admin or president" already chosen: /clubs has both
 * (launch order S4: halfway down and at the end), and /pricing the first, halfway down (S9).
 */
export const SIGN_UP_FORMS = {
  middle: {
    place: 'club-middle',
    label: 'Get club early access',
    role: 'club_admin' satisfies WaitlistRole,
  },
  bottom: {
    place: 'club-bottom',
    label: 'Put your club on the list',
    role: 'club_admin' satisfies WaitlistRole,
  },
} as const;

/** The hunter beta form halfway down /features (launch order S9), "Hunter" already chosen. */
export const FEATURES_SIGN_UP = {
  place: 'features',
  label: 'Join the hunter beta',
  role: 'hunter' satisfies WaitlistRole,
} as const;

/**
 * The radio guide's two forms (launch order S5): the hunter beta halfway down, "Hunter" already
 * chosen as on /features, and the beta list at the end.
 */
export const RADIOS_SIGN_UPS = {
  middle: { ...FEATURES_SIGN_UP, place: 'radios-middle' },
  bottom: { place: 'radios-bottom', label: 'Get beta news before your radio arrives' },
} as const;

/** /about's one form, the beta list at the end (launch order S6), no "I am a" chosen. */
export const ABOUT_SIGN_UP = { place: 'about', label: 'Hear when the beta opens' } as const;
