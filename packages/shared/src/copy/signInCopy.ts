// The words of the email-code sign-in, shared by the app and the web admin so both
// say the same thing. Plain language; no passwords.
import { SOMETHING_WENT_WRONG } from './appWords';
import type { CodeChallenge, CognitoAuthErrorCode } from '../api/cognito';
import { agreementSentence } from './legal';

/** Digits in the code Cognito emails to confirm a new account (sign-up). */
export const SIGN_UP_CODE_LENGTH = 6;
/** Digits in the code Cognito emails to sign in an existing account (EMAIL_OTP). */
export const EMAIL_OTP_CODE_LENGTH = 8;

/**
 * Minutes an EMAIL_OTP sign-in code works: the user pool client's AuthSessionValidity
 * (10 minutes, Request #11), which is also the EMAIL_OTP lifetime.
 */
export const EMAIL_OTP_VALID_MINUTES = 10;

/**
 * Seconds before "Send a new code" works again after a code is sent (app and web admin),
 * so a hunter waiting on a slow inbox does not trigger Cognito's send limits.
 */
export const RESEND_CODE_COOLDOWN_SECONDS = 30;

/** The emailed code for a challenge: how many digits, and how long it works (in words). */
export interface EmailCodeRules {
  readonly length: number;
  readonly validFor: string;
}

const CODE_RULES: Record<CodeChallenge['kind'], EmailCodeRules> = {
  // Cognito: sign-up confirmation codes last 24 hours; EMAIL_OTP sign-in codes last the
  // session validity (EMAIL_OTP_VALID_MINUTES).
  signUp: { length: SIGN_UP_CODE_LENGTH, validFor: '24 hours' },
  signIn: { length: EMAIL_OTP_CODE_LENGTH, validFor: `${EMAIL_OTP_VALID_MINUTES} minutes` },
};

/** The one place the expected code depends on the challenge kind. */
export function emailCodeRules(kind: CodeChallenge['kind']): EmailCodeRules {
  return CODE_RULES[kind];
}

/** A countdown in minutes and seconds: "0:42". */
const minutesSeconds = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Who signs in: said first on the web's and the app's sign-in. */
const FOR_CLUB = 'For club admins and members.';

export const signInCopy = {
  title: 'Sign in to your club',
  intro: `${FOR_CLUB} We email you a code, no password.`,
  /**
   * The app's sign-in, under the title (Design, 2026-12-17): who it is for, and that hunting over
   * the radio is free with no account, so a hunter never thinks the app needs one.
   */
  reassurance: `${FOR_CLUB} Hunting free over radio needs no account.`,
  /** The code step's title. */
  checkEmail: 'Check your email',
  email: 'Email',
  emailPlaceholder: 'you@example.com',
  /**
   * Under the app's email field until it holds an address (`isPlausibleEmail`): why Send code is
   * not ready yet, so the button is never greyed out with no reason given.
   */
  emailNeeded: 'Enter your email address, like name@example.com, to get a code.',
  sendCode: 'Send code',
  sending: 'Sending code… this can take a few seconds',
  codeSent: (email: string) => `Enter the code from the email we sent to ${email}.`,
  codeHelp: (kind: CodeChallenge['kind']) =>
    `The code works for ${emailCodeRules(kind).validFor}. Not in your inbox? Check your spam folder.`,
  /** The code field's label, from the code length rule: "8-digit code". */
  code: (kind: CodeChallenge['kind']) => `${emailCodeRules(kind).length}-digit code`,
  codeIncomplete: (kind: CodeChallenge['kind']) =>
    `Enter all ${emailCodeRules(kind).length} digits of the code from the email.`,
  confirm: 'Sign in',
  signingIn: 'Signing in…',
  resend: 'Send a new code',
  /** The resend button while it waits: "Send a new code in 0:24". */
  resendIn: (seconds: number) => `Send a new code in ${minutesSeconds(seconds)}`,
  resent: 'We sent a new code.',
  useOtherEmail: 'Use a different email',
  /** Under the sign-in form (app and web, M5/M6): the Terms and Privacy Policy, each a link. */
  agreement: agreementSentence('By continuing you agree'),
  /** Under the web sign-in form, for a hunter with no club: the app needs no account. */
  freeApp: 'Hunting with friends? The app is free and needs no account.',
  errors: {
    wrong_code: 'That code is not right. Check the email and try again.',
    code_expired: 'That code has expired. Ask for a new one.',
    too_many_attempts: 'Too many tries. Wait a few minutes, then try again.',
    invalid_email: 'Check the email address.',
    network: 'No connection. Try again when you have signal.',
    unknown: SOMETHING_WENT_WRONG,
  } satisfies Record<CognitoAuthErrorCode, string>,
} as const;

/** What a typed or pasted code becomes: digits only, nothing cut off (checked on submit). */
export const codeDigits = (input: string) => input.replace(/\D/g, '');

/**
 * The code field's next value when its text changes (app and web admin): digits only. One
 * keystroke past `maxLength` is ignored, as a field's maxlength would; a longer change (a paste
 * or an autofill) is kept whole so it is refused on submit, never cut down to fit.
 */
export function nextCode(previous: string, input: string, maxLength: number): string {
  const digits = codeDigits(input);
  const typedPastEnd = digits.length > maxLength && digits.length === previous.length + 1;
  return typedPastEnd ? previous : digits;
}

/**
 * The dawn scene's pause button (the home page hero and the web sign-in page): the label says
 * what a press does. @huntclub/design's bindDawnPause swaps them.
 */
export const dawnPauseCopy = {
  pause: 'Pause background',
  play: 'Play background',
} as const;
