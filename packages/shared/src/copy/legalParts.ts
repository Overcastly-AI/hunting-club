// The pieces both legal documents share (./legal puts them together): their shape, the version
// and effective date line, the safety note and how to reach us. Plain language, and only what
// the code does: every fact is checked against it (docs/STATUS.md, legal baseline 2026-12-12).
import { OPERATOR, OPERATOR_LINE, SUPPORT_EMAIL } from '../app';
import { formatLongDay } from '../clock';

/**
 * The plain safety note (docs/SPEC.md "Safety"): the app's settings and the Terms say it
 * word for word. The only wording anywhere that mentions 911.
 */
export const SAFETY_NOTE = 'For emergencies, call 911 from your phone if you have service.';

export interface LegalSection {
  readonly heading: string;
  readonly paragraphs: readonly string[];
}

/** One published version of a document: its number, the day it took effect and what changed. */
export interface LegalChange {
  readonly version: number;
  /** YYYY-MM-DD. */
  readonly effective: string;
  readonly note: string;
}

export interface LegalDoc {
  readonly title: string;
  readonly intro: string;
  /** Every version, oldest first: the last one is in effect (L2). */
  readonly changes: readonly LegalChange[];
  readonly sections: readonly LegalSection[];
}

/** The version in effect: the document's last change. */
export const currentVersion = (doc: Pick<LegalDoc, 'changes'>): LegalChange =>
  doc.changes[doc.changes.length - 1]!;

/** "Version 1, effective December 12, 2026": under the title on the web page and in the app. */
export function effectiveLine(doc: Pick<LegalDoc, 'changes'>): string {
  const { version, effective } = currentVersion(doc);
  return `Version ${version}, effective ${formatLongDay(effective)}`;
}

/** The changelog paragraph lines: "Version 1 (December 12, 2026): First published version." */
export const changeLines = (changes: readonly LegalChange[]) =>
  changes.map((c) => `Version ${c.version} (${formatLongDay(c.effective)}): ${c.note}`);

/** The first version of both documents (owner decisions and legal baseline, 2026-12-12). */
export const FIRST_VERSION: LegalChange = {
  version: 1,
  effective: '2026-12-12',
  note: 'First published version.',
};

/** "We" in both documents: the operator (compliance correction, 2026-12-12 01:39 UTC). */
export const WE = `${OPERATOR} ('we')`;

/** Who we are, first in both documents: the operator line, then what "we" means. */
export const WHO_WE_ARE: LegalSection = {
  heading: 'Who we are',
  paragraphs: [OPERATOR_LINE, `In this document, "we" means ${OPERATOR}.`],
};

/** How to reach us (L1): the support email, and the club admin for club matters. */
export const CONTACT_SECTION: LegalSection = {
  heading: 'Contact us',
  paragraphs: [
    `Email ${SUPPORT_EMAIL}. For questions about your club, such as its members, land and settings, you can also ask your club admin.`,
  ],
};
