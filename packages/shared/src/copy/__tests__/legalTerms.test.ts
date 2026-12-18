// The terms, what both legal documents share, and the agreement sentences.

import { APP_NAME, legalUrl, LEGAL_ORIGIN, OPERATOR, SUPPORT_EMAIL, WEB_DOMAINS } from '../../app';
import {
  agreementSentence,
  BILLING_AGREEMENT,
  CHECKOUT_AGREEMENT,
  effectiveLine,
  LEGAL_DOCS,
  privacyPolicy,
  SAFETY_NOTE,
  sentenceDocs,
  sentenceMarkdown,
  sentenceText,
  termsOfUse,
} from '../legal';
import {
  checkoutSubmitMessage,
  CLUB_PRICING,
  REFUND_POLICY,
  renewalDisclosure,
} from '../../pricing';
import { signInCopy } from '../signInCopy';

import { section, text } from '../../testing/legalFixtures';

// The owner's wording, typed out here once so a change to it shows in review.
const OWNER_REFUND_POLICY =
  "Club plans start with a 14-day free trial. If you cancel during the trial, you won't be charged. Annual plans renew automatically each year until canceled. If you request a refund within 14 days of an annual charge, we'll refund it in full. After 14 days, payments are non-refundable, and we don't give partial or prorated refunds. To cancel or request a refund, use the Billing page or email hello@overcastly.com.";

describe('terms', () => {
  const terms = text(termsOfUse);

  it('opens with the agreement and the eligibility rules, word for word', () => {
    expect(terms).toContain(
      `These Terms are an agreement between you and ${OPERATOR} ('we'). By using ${APP_NAME} you agree to them and to our Privacy Policy.`,
    );
    expect(section(termsOfUse, 'Eligibility')).toBe(
      `You must be at least 13 years old to use ${APP_NAME}. If you are under 18, you may use it only with the permission and supervision of a parent or legal guardian, who agrees to these Terms for you. You must be 18 or older to buy or manage a paid club plan. Hunting laws, including youth hunting and hunter-education rules, still apply to you.`,
    );
  });

  it('puts hunting law, land permission and field limits on the hunter', () => {
    expect(terms).toContain('The app does not tell you what is legal.');
    expect(terms).toContain('Do not trespass.');
    expect(terms).toContain('Have another way to get help');
    expect(terms).toContain(SAFETY_NOTE);
    expect(terms).toMatch(/Ask for a Hand, is free/);
  });

  it('sells club plans on the web only, at the shared prices, with the owner refund terms', () => {
    expect(REFUND_POLICY).toBe(OWNER_REFUND_POLICY);
    const subs = section(termsOfUse, 'Subscriptions, trials and refunds');
    expect(subs).toContain(REFUND_POLICY);
    expect(subs).toContain(CLUB_PRICING.intervals.year.price);
    expect(subs).toContain(CLUB_PRICING.intervals.month.price);
    expect(subs).toMatch(/only on the web.*not sold through Apple's App Store or Google Play/s);
  });

  it('has the standard limits, Alabama law and contact', () => {
    expect(terms).toMatch(/"as is" and "as available"/);
    expect(terms).toMatch(/greater of the amount you paid us in the last 12 months or \$50/);
    expect(terms).toMatch(/injury, death, trespass or game-law violations/);
    expect(section(termsOfUse, 'Governing law')).toMatch(/State of Alabama/);
    expect(terms).toContain(SUPPORT_EMAIL);
  });
});

describe('both documents', () => {
  it('carry a version and effective date, with a changelog', () => {
    for (const doc of Object.values(LEGAL_DOCS)) {
      expect(effectiveLine(doc)).toBe('Version 1, effective December 12, 2026');
      expect(section(doc, 'Changes')).toContain('Version 1 (December 12, 2026)');
    }
  });

  it('give the support email and the club admin as contacts (L1)', () => {
    for (const doc of Object.values(LEGAL_DOCS)) {
      expect(section(doc, 'Contact us')).toContain(SUPPORT_EMAIL);
      expect(section(doc, 'Contact us')).toContain('club admin');
    }
  });

  it('never mention shooting hours or read like a 911 call', () => {
    for (const doc of [privacyPolicy, termsOfUse]) {
      expect(text(doc)).not.toMatch(/shooting hours|SOS|emergency alert|Draft/i);
    }
  });
});

describe('agreement sentences', () => {
  it('names the Terms and Privacy Policy, each a document link', () => {
    expect(sentenceText(signInCopy.agreement)).toBe(
      'By continuing you agree to the Terms and Privacy Policy.',
    );
    expect(sentenceDocs(signInCopy.agreement)).toEqual(['terms', 'privacy']);
    expect(sentenceText(BILLING_AGREEMENT)).toBe(
      'By starting your plan, you agree to the Terms and Privacy Policy.',
    );
    expect(sentenceText(agreementSentence('I agree'))).toBe(
      'I agree to the Terms and Privacy Policy.',
    );
  });

  it('links Checkout to the one policy origin (the dev domain until overcastly.com)', () => {
    expect(LEGAL_ORIGIN).toBe(`https://${WEB_DOMAINS.dev}`);
    expect(sentenceMarkdown(CHECKOUT_AGREEMENT)).toBe(
      `I agree to the [Terms](${legalUrl('terms')}) and [Privacy Policy](${legalUrl('privacy')}).`,
    );
    expect(legalUrl('privacy')).toBe('https://huntclub-dev.jaycobjones.com/privacy');
  });

  it('discloses price, renewal and how to cancel before payment', () => {
    expect(renewalDisclosure('year', true)).toBe(
      `After the 14-day free trial, the club plan is ${CLUB_PRICING.intervals.year.price} and renews automatically each year until you cancel. Cancel anytime on the Billing page or by emailing ${SUPPORT_EMAIL}.`,
    );
    expect(renewalDisclosure('month', false)).toMatch(
      /\$10\/month, charged today, and renews automatically each month/,
    );
    expect(checkoutSubmitMessage('year', true)).toMatch(
      /renews automatically each year.*refunded in full if you ask within 14 days/,
    );
  });
});
