import { APP_NAME } from '@huntclub/shared';
import { BETA_ANCHOR } from '@huntclub/shared/app';
import { WaitlistForm } from '../forms/SiteForms';
import { Band, PageHead, Rows, SectionHead, TextLink } from '../layout';
import { CTAS, SUPPORT_EMAIL_LINK } from '../routes';

/**
 * The platform line, then the link to the beta list (launch lead, 2026-12-12): iPhone only for
 * now, and no promise about other phones.
 */
export const IPHONE_ONLY_LINE = `${APP_NAME} is iPhone-only for now.`;

/** What "beta" means here, in plain words. No store badges or links until the listings exist. */
export const BETA_POINTS = [
  'The app is still being tested on iPhone.',
  'It is not in the App Store yet, so there is nothing to download here today.',
  'Features may still change before release.',
] as const;

export function Download() {
  return (
    <>
      <PageHead
        title={`Join the ${APP_NAME} iPhone beta`}
        lede={
          <>
            {IPHONE_ONLY_LINE} <TextLink href={CTAS.beta.href}>{CTAS.beta.label}</TextLink>.
          </>
        }
      />

      {/* The beta list: every "Join the iPhone beta" lands here (its script focuses the email). */}
      <Band
        id={BETA_ANCHOR}
        className="scroll-mt-14"
        wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12"
      >
        <SectionHead
          title="Join the beta list"
          lede="Leave your email and we'll tell you when the beta opens and when the app is in the App Store. When it is, this page will link to it."
        />
        <WaitlistForm variant="full" />
      </Band>

      <Band wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
        <SectionHead title="What beta means" />
        <div className="grid gap-6">
          <Rows plain rows={BETA_POINTS.map((point) => ({ title: point }))} />
          <p className="text-muted-foreground">
            Questions? Email{' '}
            <TextLink href={SUPPORT_EMAIL_LINK.href}>{SUPPORT_EMAIL_LINK.label}</TextLink>.
          </p>
        </div>
      </Band>

      <Band wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
        <SectionHead title="What you need" />
        <Rows
          rows={[
            { title: 'A phone', text: 'An iPhone.' },
            {
              title: 'A radio for each hunter',
              text: 'A Meshtastic radio with GPS, running stock Meshtastic firmware. Sold separately.',
            },
          ]}
        />
      </Band>

      <Band wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
        <SectionHead title="Joining someone?" />
        <Rows
          rows={[
            {
              title: 'Hunting with a party',
              text: 'Ask the host for the party QR code and scan it in the app.',
            },
            {
              title: 'Joining a club',
              text: 'Your club admin sends you an invite link or QR code.',
            },
          ]}
        />
      </Band>
    </>
  );
}
