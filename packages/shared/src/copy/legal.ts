// Privacy Policy and Terms, shared by the website and the app (./legalPrivacy, ./legalTerms,
// their pieces in ./legalParts), and the sentence that names them wherever someone agrees to
// them (sign-in, Billing, Stripe Checkout). Bundled in the app, so they read the same offline.
import { legalUrl } from '../app';
import { privacyPolicy } from './legalPrivacy';
import { termsOfUse } from './legalTerms';

export * from './legalParts';
export {
  privacyPolicy,
  RATE_LIMIT_IP_WORDS,
  WEBSITE_FORMS_HEADING,
  WEBSITE_VISITS_HEADING,
} from './legalPrivacy';
export { termsOfUse } from './legalTerms';

/** Privacy and Terms by id: the web paths (LEGAL_PATHS) and the app routes use these ids. */
export const LEGAL_DOCS = { privacy: privacyPolicy, terms: termsOfUse } as const;
export type LegalDocId = keyof typeof LEGAL_DOCS;

export function isLegalDocId(value: unknown): value is LegalDocId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(LEGAL_DOCS, value);
}

/** A sentence naming the Terms and the Privacy Policy: words, and each document where it links. */
export type LegalSentence = readonly (string | { readonly doc: LegalDocId })[];

/**
 * "<lead> to the Terms and Privacy Policy.", each document a link: "By continuing you agree"
 * (sign-in, M5/M6), "By starting your plan, you agree" (Billing, M4), "I agree" (Checkout).
 */
export const agreementSentence = (lead: string): LegalSentence => [
  `${lead} to the `,
  { doc: 'terms' },
  ' and ',
  { doc: 'privacy' },
  '.',
];

/** The documents a sentence links, in order (each surface draws them as links). */
export const sentenceDocs = (sentence: LegalSentence): LegalDocId[] =>
  sentence.flatMap((part) => (typeof part === 'string' ? [] : [part.doc]));

/** A sentence as plain words: each document by its title. */
export const sentenceText = (sentence: LegalSentence): string =>
  sentence.map((part) => (typeof part === 'string' ? part : LEGAL_DOCS[part.doc].title)).join('');

/** A sentence in Markdown, each document linked at LEGAL_ORIGIN (Stripe Checkout's custom text). */
export const sentenceMarkdown = (sentence: LegalSentence): string =>
  sentence
    .map((part) =>
      typeof part === 'string' ? part : `[${LEGAL_DOCS[part.doc].title}](${legalUrl(part.doc)})`,
    )
    .join('');

/** Next to the web Billing page's start button (M4), before Stripe Checkout. */
export const BILLING_AGREEMENT = agreementSentence('By starting your plan, you agree');

/** Stripe Checkout's terms-of-service checkbox words (consent_collection, M4). */
export const CHECKOUT_AGREEMENT = agreementSentence('I agree');

/** "See the Terms and Privacy Policy.": under the refund terms on web Billing. */
export const SEE_LEGAL: LegalSentence = [
  'See the ',
  { doc: 'terms' },
  ' and ',
  { doc: 'privacy' },
  '.',
];
