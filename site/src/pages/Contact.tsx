import { ContactForm } from '../forms/ContactForm';
import { Band, PageHead, TextLink } from '../layout';
import { PAGE_PATHS } from '../routes';
import { SUPPORT_EMAIL_LINK } from '../links';

export function Contact() {
  return (
    <>
      <PageHead
        title="Contact us"
        lede={
          <>
            Email <TextLink href={SUPPORT_EMAIL_LINK.href}>{SUPPORT_EMAIL_LINK.label}</TextLink> or
            send us a message below about the app, radios, or club plans and billing. We reply by
            email.
          </>
        }
      />
      <Band wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="max-w-column">
          <ContactForm />
        </div>
        <div className="grid max-w-measure gap-4 text-muted-foreground">
          <p>Club members: your club admin can help with invites, stands and the roster.</p>
          <p>
            Prices and billing questions are on the{' '}
            <TextLink href={PAGE_PATHS.pricing}>pricing page</TextLink>.
          </p>
        </div>
      </Band>
    </>
  );
}
