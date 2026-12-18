import { APP_NAME } from '@huntclub/shared';
import { FAQ, faqAnchor } from '../faq';
import { Band, PageHead, TextLink } from '../layout';
import { CONTACT_US } from '../links';

export function Faq() {
  return (
    <>
      <PageHead
        title={`${APP_NAME} FAQ: cell service, radios and clubs`}
        lede="Plain answers about cell service, radios, what is free and what clubs pay for."
      />
      <Band>
        {/* Every answer shows: no tapping to read, for hunters in gloves at the truck. Each
            question is a heading (a dt may not hold one), its answer the paragraph under it. */}
        <div className="grid max-w-table border-t border-border">
          {FAQ.map((item) => (
            <section
              key={item.q}
              id={faqAnchor(item.q)}
              className="grid scroll-mt-24 gap-1 border-b border-border py-4"
            >
              <h2 className="text-title">{item.q}</h2>
              <p className="text-muted-foreground">{item.a}</p>
            </section>
          ))}
        </div>
        <p className="mt-6">
          Something else? <TextLink href={CONTACT_US.href}>{CONTACT_US.label}</TextLink>.
        </p>
      </Band>
    </>
  );
}
