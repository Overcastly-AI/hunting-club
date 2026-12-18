// The public site's two forms (launch order B1): the beta list sign-up and the contact
// message. One source for the site's form script (it validates before sending) and the
// site-forms Lambda (it validates again before storing): the fields, their choices and limits,
// the words for a problem, the paths and the answers.
//
// zod/mini, not zod: this module is bundled into a small script on every site page.
import * as z from 'zod/mini';
import type { SITE_PAGE_PATHS } from '../app';
import { errorText } from '../copy/errorCopy';
import { DAY_MS, HOUR_MS } from '../time';
import { US_STATES } from '../usStates';

/** Paths on the site-forms Function URL. */
export const SITE_FORM_PATHS = {
  waitlist: '/waitlist',
  contact: '/contact',
} as const;
export type SiteFormKind = keyof typeof SITE_FORM_PATHS;

/** "I am a": the value stored, and the words on the form. */
export const WAITLIST_ROLES = {
  hunter: 'Hunter',
  club_admin: 'Club admin or president',
  both: 'Both',
} as const;
export type WaitlistRole = keyof typeof WAITLIST_ROLES;

/** "Do you own a Meshtastic radio?", in the form's order (launch order S2: "Not yet" offers help). */
export const RADIO_ANSWERS = {
  yes: 'Yes',
  not_yet: 'Not yet — help me pick one',
  no: 'No',
} as const;
export type RadioAnswer = keyof typeof RADIO_ANSWERS;

/** The states on the form's optional select (postal code → name). */
export const WAITLIST_STATES = US_STATES;

/**
 * The page a beta list form was sent from (launch order S9): the site's pages with a beta list
 * form of their own (the footer's counts as its page's on /features and /pricing). Sent in a
 * hidden field, checked here and by the Lambda, and only ever counted (the site's visit counts,
 * siteAnalytics.ts): never stored with the sign-up. A form on any other page sends none.
 */
export const FORM_SOURCES = [
  'home',
  'clubs',
  'features',
  'pricing',
  'download',
  'radios',
  'about',
] as const satisfies readonly (keyof typeof SITE_PAGE_PATHS)[];
export type FormSource = (typeof FORM_SOURCES)[number];

/** The hidden field that carries a form's FormSource. */
export const FORM_SOURCE_FIELD = 'source';

/**
 * A field people never see (hidden from view and from screen readers). Anything typed in it is a
 * bot: the Lambda answers as if it worked and stores nothing.
 */
export const HONEYPOT_FIELD = 'website';

export const SITE_FORM_LIMITS = {
  /** RFC 5321's longest address. */
  emailMax: 254,
  nameMax: 100,
  messageMax: 4000,
  honeypotMax: 500,
} as const;

/**
 * How long a contact message is kept (Legal, 2026-12-17): DynamoDB TTL deletes it after this, and
 * the Privacy Policy says it.
 */
export const CONTACT_MESSAGE_RETENTION_DAYS = 180;
export const CONTACT_MESSAGE_RETENTION_MS = CONTACT_MESSAGE_RETENTION_DAYS * DAY_MS;

/** Largest request body the Lambda reads; anything bigger is refused as invalid. */
export const SITE_FORM_BODY_MAX_BYTES = 8 * 1024;

/**
 * Sends per address (the caller's IP, keyed with the day's salt: club-data rateKey.ts) across both forms in a rolling window; more is
 * answered 429. Generous for a person, a wall for a script.
 */
export const SITE_FORM_RATE_LIMIT = { max: 5, windowMs: HOUR_MS } as const;

/** The words for each problem: they name the rule and never repeat what was typed. */
export const SITE_FORM_PROBLEMS = {
  email: 'Enter an email address like name@example.com.',
  consent: 'Tick the box so we can email you about the launch and beta.',
  choice: 'Choose one of the answers.',
  name: `Enter your name (up to ${SITE_FORM_LIMITS.nameMax} characters).`,
  message: `Write a message (up to ${SITE_FORM_LIMITS.messageMax} characters).`,
  unexpected: 'Leave this field empty.',
} as const;

/** The words a visitor reads on the forms. */
export const SITE_FORM_COPY = {
  consent: 'Email me about the launch and beta',
  waitlistDone:
    "You're on the list. We'll email you when the beta opens and when the app is in the App Store.",
  contactDone: "Message sent. We'll reply to the email address you gave.",
  sending: 'Sending…',
  rateLimited: errorText('Too many sends from this connection.', 'Try again in an hour.'),
  failed: errorText("Couldn't send.", 'Check your connection and try again.'),
  notOpen: errorText("The form isn't open yet.", 'Try again soon.'),
  /** A field the Lambda refused in words the form does not know. */
  fieldRefused: errorText('This answer was not accepted.', 'Check it and send again.'),
} as const;

const choiceOf = <T extends Record<string, string>>(choices: T) =>
  z.enum(Object.keys(choices) as [keyof T & string, ...(keyof T & string)[]], {
    error: SITE_FORM_PROBLEMS.choice,
  });

/** Stored trimmed and in lower case, so the same address always gives the same list entry. */
const emailSchema = z
  .string({ error: SITE_FORM_PROBLEMS.email })
  .check(
    z.trim(),
    z.toLowerCase(),
    z.maxLength(SITE_FORM_LIMITS.emailMax, { error: SITE_FORM_PROBLEMS.email }),
    z.email({ error: SITE_FORM_PROBLEMS.email }),
  );

const honeypotSchema = z.optional(
  z.string().check(z.maxLength(SITE_FORM_LIMITS.honeypotMax, SITE_FORM_PROBLEMS.unexpected)),
);

/** Text with 1..max characters after trimming (stored trimmed). */
const textOf = (max: number, problem: string) =>
  z
    .string({ error: problem })
    .check(z.trim(), z.minLength(1, { error: problem }), z.maxLength(max, { error: problem }));

/**
 * The beta list sign-up. Only the email and the ticked box are required: the footer's short form
 * sends just those, the download page's form the questions too.
 */
export const WaitlistSignupSchema = z.object({
  email: emailSchema,
  role: z.optional(choiceOf(WAITLIST_ROLES)),
  radio: z.optional(choiceOf(RADIO_ANSWERS)),
  state: z.optional(choiceOf(WAITLIST_STATES)),
  consent: z.literal(true, { error: SITE_FORM_PROBLEMS.consent }),
  [FORM_SOURCE_FIELD]: z.optional(z.enum(FORM_SOURCES, { error: SITE_FORM_PROBLEMS.choice })),
  [HONEYPOT_FIELD]: honeypotSchema,
});
export type WaitlistSignup = z.infer<typeof WaitlistSignupSchema>;

/** A message from the contact page. */
export const ContactMessageSchema = z.object({
  name: textOf(SITE_FORM_LIMITS.nameMax, SITE_FORM_PROBLEMS.name),
  email: emailSchema,
  message: textOf(SITE_FORM_LIMITS.messageMax, SITE_FORM_PROBLEMS.message),
  [HONEYPOT_FIELD]: honeypotSchema,
});
export type ContactMessage = z.infer<typeof ContactMessageSchema>;

/** Each form's schema, by kind (the Lambda's routes and the site's script). */
export const SITE_FORM_SCHEMAS = {
  waitlist: WaitlistSignupSchema,
  contact: ContactMessageSchema,
} as const;

/** The first problem of each field a schema refused (field name → words). */
export function fieldProblems(error: z.core.$ZodError): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? '');
    problems[field] ??= issue.message;
  }
  return problems;
}

/** Error codes the site-forms Lambda answers with. */
export const SITE_FORM_ERRORS = {
  invalid: 400,
  not_found: 404,
  method_not_allowed: 405,
  rate_limited: 429,
  internal: 500,
  not_configured: 503,
} as const;
export type SiteFormError = keyof typeof SITE_FORM_ERRORS;

/**
 * Every answer of the site-forms Lambda. A success says nothing more: a sign-up for an address
 * already on the list, and a bot's, get the same answer as a new one.
 */
export type SiteFormResponse =
  | { ok: true }
  | {
      error: {
        code: SiteFormError;
        message: string;
        /** Field name → the problem's words (invalid only). */
        fields?: Record<string, string>;
      };
    };
