import { APP_NAME } from '@huntclub/shared';
import { FAQ } from '../faq';
import { Band, PageHead, TextLink } from '../layout';
import { PAGE_PATHS } from '../routes';

export function Faq() {
  return (
    <>
      <PageHead
        title={`${APP_NAME} FAQ: cell service, radios and clubs`}
        lede="Plain answers about cell service, radios, what is free and what clubs pay for."
      />
      <Band>
        {/* Every answer shows: no tapping to read, for hunters in gloves at the truck. */}
        <dl className="grid max-w-[55rem] border-t border-border">
          {FAQ.map((item) => (
            <div key={item.q} className="grid gap-1 border-b border-border py-4">
              <dt>
                <h2 className="text-title">{item.q}</h2>
              </dt>
              <dd className="text-muted-foreground">{item.a}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6">
          Something else? <TextLink href={PAGE_PATHS.contact}>Contact us</TextLink>.
        </p>
      </Band>
    </>
  );
}
