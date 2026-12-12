import {
  APP_NAME,
  legalUrl,
  LEGAL_ORIGIN,
  OPERATOR,
  OPERATOR_LINE,
  SUPPORT_EMAIL,
  WEB_DOMAINS,
} from '../app';
import { ACCOUNT_DELETION } from '../accountDeletion';
import { APP_LABELS, CRASH_REPORTS_SETTING_PATH, DELETE_ACCOUNT_APP_PATH } from '../appWords';
import { CLOUD_ENVIRONMENTS } from '../cloud';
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
  RATE_LIMIT_IP_WORDS,
  WEBSITE_FORMS_HEADING,
  WEBSITE_VISITS_HEADING,
  type LegalDoc,
} from '../legal';
import { PROPERTIES_PER_CLUB_MAX } from '../limits';
import { ADD_EXACT_SPOT, LOCATION_POLICY_LABELS, SHOW_EXACT_LOCATION } from '../locationPrivacy';
import { checkoutSubmitMessage, CLUB_PRICING, REFUND_POLICY, renewalDisclosure } from '../pricing';
import { signInCopy } from '../signInCopy';
import { SHARE_REFS } from '../shareLinks';
import { PAGE_VIEW_RATE_LIMIT, SITE_ANALYTICS_RETENTION_DAYS } from '../siteAnalytics';
import { HOUR_MS } from '../time';

const text = (doc: LegalDoc) =>
  [doc.intro, ...doc.sections.flatMap((s) => [s.heading, ...s.paragraphs])].join('\n');
const section = (doc: LegalDoc, heading: string) =>
  doc.sections.find((s) => s.heading === heading)!.paragraphs.join('\n');

// The owner's wording, typed out here once so a change to it shows in review.
const OWNER_REFUND_POLICY =
  "Club plans start with a 14-day free trial. If you cancel during the trial, you won't be charged. Annual plans renew automatically each year until canceled. If you request a refund within 14 days of an annual charge, we'll refund it in full. After 14 days, payments are non-refundable, and we don't give partial or prorated refunds. To cancel or request a refund, use the Billing page or email hello@overcastly.com.";

describe('privacy policy', () => {
  const privacy = text(privacyPolicy);

  it('says who runs the app first, word for word, and what "we" means', () => {
    expect(OPERATOR_LINE).toBe(
      `${APP_NAME} is operated by Jaycob Jones, Pell City, Alabama (contact: hello@overcastly.com).`,
    );
    for (const doc of [privacyPolicy, termsOfUse]) {
      expect(doc.sections[0]!.paragraphs[0]).toBe(OPERATOR_LINE);
      expect(text(doc)).not.toMatch(/doing business as/);
    }
    expect(privacy).toContain(`"we" means ${OPERATOR}`);
  });

  it('states the privacy facts from docs/SPEC.md', () => {
    expect(privacy).toMatch(/you have no account, and nothing about you is stored on our servers/);
    expect(privacy).toMatch(
      /shared only while you are checked in or while your Ask for a Hand is open\. Otherwise, nothing is shared/,
    );
    expect(privacy).toContain(`AWS) in their ${CLOUD_ENVIRONMENTS.dev.region} data centers`);
    expect(privacy).toMatch(
      /What your messages say, and the secrets that encrypt them, are never written to logs/,
    );
  });

  it('lists what the club service stores about a member, and what Stripe keeps', () => {
    const account = section(privacyPolicy, 'Club accounts');
    for (const fact of [
      'your email address and the user ID Amazon Cognito gives your account',
      'the name and initials you show your club',
      'which version of the app you have',
    ]) {
      expect(account).toContain(fact);
    }
    expect(section(privacyPolicy, 'Payments')).toMatch(
      /Stripe collects the payer's name, email address and card details there.*we don't store them/,
    );
  });

  it('says a harvest shared with the club is stored there, and how (app harvest/clubUpload.ts)', () => {
    expect(privacy).toContain(
      'Your live location, check-ins and messages are not sent to the club service.',
    );
    expect(section(privacyPolicy, 'Harvests')).toContain(
      'A harvest you choose to share with your club is stored there, with its spot (or only its zone under Zone only), species, sex, notes and time.',
    );
    expect(section(privacyPolicy, 'Harvests')).toMatch(/signed in to the club and its plan is on/);
    expect(section(privacyPolicy, 'Club accounts')).toContain(
      'the harvests you share with the club',
    );
    expect(privacy).not.toMatch(/does not send harvests/);
  });

  it('describes crash reports as the app sends them, under the real setting', () => {
    const crash = section(privacyPolicy, 'Crash reports');
    expect(CRASH_REPORTS_SETTING_PATH).toBe('Club tab → About → Send crash reports');
    expect(crash).toContain(`you leave ${CRASH_REPORTS_SETTING_PATH} on`);
    expect(crash).toContain('to Sentry (Functional Software, Inc.) so we can fix bugs');
    expect(crash).toContain(
      'Crash reports contain no location, messages, screenshots or account details',
    );
  });

  it('names every outside service the app or site calls', () => {
    const who = section(privacyPolicy, 'Who else sees your data');
    for (const name of [
      'Amazon Web Services',
      'Amazon Cognito',
      'Stripe',
      'Sentry',
      'US National Weather Service',
      'USGS',
      'OpenFreeMap',
      'AWS terrain tiles',
      'US Census Bureau',
    ]) {
      expect(who).toContain(name);
    }
    expect(who).toContain('rounded to about 10 meters');
    expect(who).toContain(
      'Map tile servers and our website host keep standard access logs (IP address, time, page or tile) for up to 90 days for security.',
    );
  });

  it('never promises check-ins stay private without a party or a club', () => {
    const messages = section(privacyPolicy, 'Messages');
    expect(messages).toContain(
      "encrypted with your party's or club's secret, so people without that secret can't read them",
    );
    expect(messages).toMatch(/without a party or a club.*anyone nearby with one could read/s);
  });

  it('keeps the owner retention, rights and children wording', () => {
    expect(section(privacyPolicy, 'How long we keep data')).toContain(
      'We keep your account data, club data and shared harvests until you delete them or your account. When you delete your account, we remove your personal data within 30 days. Server logs are kept for 90 days and backups for 35 days, after which deleted data is gone from them too.',
    );
    // 5.1.1(v): deletion is in the app and the web admin, not only by email.
    const keep = section(privacyPolicy, 'How long we keep data');
    expect(keep).toContain(
      `To delete your account, use ${ACCOUNT_DELETION.action} in the app (${DELETE_ACCOUNT_APP_PATH}) or in the account menu of the club admin web page, while you have signal. You can also email ${SUPPORT_EMAIL}.`,
    );
    expect(DELETE_ACCOUNT_APP_PATH).toBe('Club tab → Club account → Delete account');
    expect(ACCOUNT_DELETION.action).toBe(APP_LABELS.deleteAccount);
    expect(section(privacyPolicy, 'Your rights')).toBe(
      `You can ask to see, correct, or delete your data, or to get a copy of it, by emailing ${SUPPORT_EMAIL}. We answer within 45 days. We do not sell your data or share it for targeted advertising, and we honor Global Privacy Control signals on our website.`,
    );
    const children = section(privacyPolicy, 'Children');
    expect(children).toContain(`${APP_NAME} is not meant for children under 13`);
    // Both stores: Apple on iPhone, Google Play on Android.
    expect(children).toContain('the age range your app store provides');
    expect(children).not.toMatch(/Apple/);
  });

  it('states the club location policy (docs/SPEC.md "Location privacy")', () => {
    expect(privacy).toContain(`up to ${PROPERTIES_PER_CLUB_MAX} properties`);
    expect(privacy).toContain(
      `${LOCATION_POLICY_LABELS.exact} or ${LOCATION_POLICY_LABELS.zone}. New clubs start on ${LOCATION_POLICY_LABELS.exact}.`,
    );
    expect(privacy).toContain(`turn on ${SHOW_EXACT_LOCATION}`);
    expect(privacy).toContain(
      `unless you use ${ADD_EXACT_SPOT} for that harvest or ${SHOW_EXACT_LOCATION} is on`,
    );
    expect(privacy).toMatch(/until you say you're OK or check out; checking out ends it/);
    expect(privacy).toMatch(/never pass through our servers/);
  });

  it("says what the website's beta list and contact forms store, and why, in one paragraph", () => {
    const forms = privacyPolicy.sections.find((s) => s.heading === WEBSITE_FORMS_HEADING)!;
    expect(forms.paragraphs).toHaveLength(1);
    const [paragraph] = forms.paragraphs;
    expect(paragraph).toMatch(/beta list form on our website stores your email address/);
    expect(paragraph).toMatch(/contact form stores your name, email address and message/);
    expect(paragraph).toContain(`keeps ${RATE_LIMIT_IP_WORDS}.`);
    expect(paragraph).toContain(`email ${SUPPORT_EMAIL}`);
    expect(paragraph).toMatch(/free hunters still have no account/);
  });

  it("says what the website's visit counts keep, and that Do Not Track and Global Privacy Control stop them (B2)", () => {
    const visits = privacyPolicy.sections.find((s) => s.heading === WEBSITE_VISITS_HEADING)!;
    expect(visits.paragraphs).toHaveLength(1);
    const [paragraph] = visits.paragraphs;
    expect(paragraph).toMatch(
      /without cookies, without storing anything in your browser and without fingerprinting/,
    );
    expect(paragraph).toMatch(
      /keeps only the page, the name of the website that linked to it .* and the day/,
    );
    // A shared link's tag (B3): only the fixed tags, never who shared it.
    expect(paragraph).toContain(
      `shared from our app or our invite page (one of 3 fixed tags: ${SHARE_REFS.join(', ').replace(/, (?=[^,]*$)/, ' or ')}; never who shared it)`,
    );
    expect(paragraph).toMatch(/no IP address, no browser or device details and no time of day/);
    expect(paragraph).toMatch(/invite page, it keeps only that the page was opened/);
    expect(paragraph).toContain(`kept for ${SITE_ANALYTICS_RETENTION_DAYS} days`);
    expect(paragraph).toMatch(
      /Do Not Track or Global Privacy Control signal, our website counts nothing/,
    );
    expect(paragraph).toContain(`keeps ${RATE_LIMIT_IP_WORDS}.`);
    expect(PAGE_VIEW_RATE_LIMIT.windowMs).toBe(HOUR_MS);
    // Never "one-way": a plain hash of an IP can be reversed; the rate limits key it by day.
    expect(text(privacyPolicy)).not.toMatch(/one-way hash/);
    expect(RATE_LIMIT_IP_WORDS).toBe(
      'a keyed hash of your IP address, using a secret we delete every day, kept for an hour',
    );
    expect(paragraph).toMatch(/The app never sends any of this/);
    // The GPC promise in Your rights is kept because the site honours Sec-GPC (siteAnalytics).
    expect(section(privacyPolicy, 'Your rights')).toContain(
      'we honor Global Privacy Control signals on our website',
    );
  });

  it('never names usage counts (club_active_day is not built)', () => {
    expect(privacy).not.toMatch(/active day|usage count/i);
  });
});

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
