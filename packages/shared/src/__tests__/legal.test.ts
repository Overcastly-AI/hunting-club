import { CLOUD_ENVIRONMENTS } from '../cloud';
import { privacyPolicy, termsOfUse, WEBSITE_FORMS_HEADING, type LegalDoc } from '../legal';
import { PROPERTIES_PER_CLUB_MAX } from '../limits';
import { ADD_EXACT_SPOT, LOCATION_POLICY_LABELS, SHOW_EXACT_LOCATION } from '../locationPrivacy';

const text = (doc: LegalDoc) =>
  [doc.intro, ...doc.sections.flatMap((s) => [s.heading, ...s.paragraphs])].join('\n');

describe('privacy and terms copy', () => {
  it('states the privacy facts from docs/SPEC.md', () => {
    const privacy = text(privacyPolicy);
    expect(privacy).toMatch(/you have no account, and nothing about you is stored on our servers/);
    expect(privacy).toMatch(
      /shared only while you are checked in or while your Ask for a Hand is open\. Otherwise, nothing is shared/,
    );
    expect(privacy).not.toMatch(/unless you change that in settings/);
    expect(privacy).toMatch(/over the radio mesh/);
    expect(privacy).toContain(`AWS) in their ${CLOUD_ENVIRONMENTS.dev.region} data centers`);
    expect(privacy).toMatch(/Stripe/);
    expect(privacy).toMatch(
      /What your messages say, and the secrets that encrypt them, are never written to logs/,
    );
    expect(privacy).toMatch(/Ask your club admin/);
  });

  it('states the club location policy (docs/SPEC.md "Location privacy")', () => {
    const privacy = text(privacyPolicy);
    expect(privacy).toContain(`up to ${PROPERTIES_PER_CLUB_MAX} properties`);
    expect(privacy).toContain(
      `${LOCATION_POLICY_LABELS.exact} or ${LOCATION_POLICY_LABELS.zone}. New clubs start on ${LOCATION_POLICY_LABELS.exact}.`,
    );
    expect(privacy).toMatch(/Nobody can choose to share only their zone/);
    expect(privacy).toContain(`turn on ${SHOW_EXACT_LOCATION}`);
    expect(privacy).toMatch(/Ask for a Hand always shares your exact location while it is open/);
    expect(privacy).toContain(
      `unless you use ${ADD_EXACT_SPOT} for that harvest or ${SHOW_EXACT_LOCATION} is on`,
    );
    // Checking out ends an open Ask for a Hand (docs/SPEC.md: HelpEnded or check-out).
    expect(privacy).toMatch(/until you say you're OK or check out; checking out ends it/);
    expect(privacy).toMatch(/never pass through our servers/);
    expect(text(privacyPolicy) + text(termsOfUse)).not.toMatch(
      /\bareas? of the club|stands, areas/,
    );
  });

  it("says what the website's beta list and contact forms store, and why, in one paragraph", () => {
    const section = privacyPolicy.sections.find((s) => s.heading === WEBSITE_FORMS_HEADING)!;
    expect(section.paragraphs).toHaveLength(1);
    const [text] = section.paragraphs;
    expect(text).toMatch(/beta list form on our website stores your email address/);
    expect(text).toMatch(/contact form stores your name, email address and message/);
    expect(text).toContain(`AWS) in their ${CLOUD_ENVIRONMENTS.dev.region} data centers`);
    expect(text).toMatch(
      /only so we can email you about the launch and beta and answer your message/,
    );
    expect(text).toMatch(/never sell them or use them for ads/);
    expect(text).toMatch(/free hunters still have no account/);
  });

  it('says the app is not an emergency service and the mesh stays free', () => {
    const terms = text(termsOfUse);
    expect(terms).toMatch(/not an emergency service/);
    expect(terms).toMatch(/call 911 from your phone if you have service/);
    expect(terms).toMatch(/Ask for a Hand, is free/);
  });

  it('never mentions legal shooting hours or reads like a 911 call', () => {
    for (const doc of [privacyPolicy, termsOfUse]) {
      expect(text(doc)).not.toMatch(/shooting hours|SOS|emergency alert/i);
    }
  });
});
