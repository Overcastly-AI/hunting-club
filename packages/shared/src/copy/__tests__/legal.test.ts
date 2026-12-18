import { APP_NAME, OPERATOR, OPERATOR_LINE, SUPPORT_EMAIL } from '../../app';
import { ACCOUNT_DELETION } from '../../accountDeletion';
import { APP_LABELS, CRASH_REPORTS_SETTING_PATH, DELETE_ACCOUNT_APP_PATH } from '../appWords';
import { CLOUD_ENVIRONMENTS } from '../../cloud';
import {
  privacyPolicy,
  termsOfUse,
  RATE_LIMIT_IP_WORDS,
  WEBSITE_FORMS_HEADING,
  WEBSITE_VISITS_HEADING,
} from '../legal';
import { PROPERTIES_PER_CLUB_MAX } from '../../limits';
import {
  ADD_EXACT_SPOT,
  LOCATION_POLICY_LABELS,
  SHOW_EXACT_LOCATION,
} from '../../club/locationPrivacy';
import { SHARE_REFS } from '../../shareLinks';
import { PRODUCT_EVENT_RETENTION_DAYS, PRODUCT_EVENT_RETENTION_MS } from '../../productEvents';
import { PAGE_VIEW_RATE_LIMIT, SITE_ANALYTICS_RETENTION_DAYS } from '../../site/siteAnalytics';
import { CONTACT_MESSAGE_RETENTION_DAYS } from '../../site/siteForms';
import { DAY_MS, HOUR_MS } from '../../time';

import { section, text } from '../../testing/legalFixtures';

const privacy = text(privacyPolicy);

describe('privacy policy', () => {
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
});

describe('privacy policy', () => {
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
});

describe('privacy policy', () => {
  it('never promises check-ins stay private without a party or a club', () => {
    const messages = section(privacyPolicy, 'Messages');
    expect(messages).toContain(
      "encrypted with your party's or club's secret, so people without that secret can't read them",
    );
    expect(messages).toMatch(/without a party or a club.*anyone nearby with one could read/s);
  });

  it('keeps the owner retention, rights and children wording', () => {
    expect(section(privacyPolicy, 'How long we keep data')).toContain(
      'We keep your account data, club data and shared harvests until you delete them or your account. When you delete your account, we remove your personal data within 30 days. Server logs are kept for up to 90 days, and if database backups are enabled they are kept for up to 35 days, after which deleted data is gone from them too.',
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
});

describe('privacy policy', () => {
  it("says what the website's beta list and contact forms store, and why, in one paragraph", () => {
    const forms = privacyPolicy.sections.find((s) => s.heading === WEBSITE_FORMS_HEADING)!;
    expect(forms.paragraphs).toHaveLength(1);
    const [paragraph] = forms.paragraphs;
    expect(paragraph).toMatch(/beta list form on our website stores your email address/);
    expect(paragraph).toMatch(/contact form stores your name, email address and message/);
    expect(paragraph).toContain(`keeps ${RATE_LIMIT_IP_WORDS}.`);
    expect(paragraph).toContain(`email ${SUPPORT_EMAIL}`);
    expect(paragraph).toMatch(/free hunters still have no account/);
    // Legal, 2026-12-17: the contact message TTL (club-data siteForms.ts) and the beta list.
    expect(paragraph).toContain(
      `Contact form messages are kept for up to ${CONTACT_MESSAGE_RETENTION_DAYS} days so we can answer and follow up. Beta list entries are kept until launch or until you ask to be removed.`,
    );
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
});

describe('privacy policy', () => {
  it('discloses club usage counts: who, what is kept, for how long, and deletion (productEvents)', () => {
    const account = section(privacyPolicy, 'Club accounts');
    expect(account).toContain(
      'For signed-in club members, the club service records basic usage and lifecycle counts',
    );
    expect(account).toContain(
      'identify you only by the club ID and a keyed hash of your user ID, never your email address, name, location or messages',
    );
    expect(account).toContain(
      `kept for ${PRODUCT_EVENT_RETENTION_DAYS} days, and deleted immediately when you delete your account`,
    );
    expect(PRODUCT_EVENT_RETENTION_DAYS * DAY_MS).toBe(PRODUCT_EVENT_RETENTION_MS);
  });
});
