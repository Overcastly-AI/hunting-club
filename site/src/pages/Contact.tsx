import { SUPPORT_EMAIL } from '@huntclub/shared/app';
import { Band, PageHead, TextLink } from '../layout';
import { PAGE_PATHS } from '../routes';

export function Contact() {
  return (
    <>
      <PageHead
        title="Contact us"
        lede={
          SUPPORT_EMAIL ? (
            <>
              Email <TextLink href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</TextLink> with
              questions about the app, radios, or club plans and billing.
            </>
          ) : (
            'A support email address is coming soon. It will be listed here.'
          )
        }
      />
      <Band>
        <div className="grid max-w-[60ch] gap-4">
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
