import { LEGAL_DRAFT_NOTICE, type LegalDoc } from '@huntclub/shared';
import { Alert, AlertDescription } from '@huntclub/ui/components/alert';
import { Info } from 'lucide-react';
import { Band, PageHead } from '../layout';

/** Privacy or Terms, from the shared copy (@huntclub/shared legal), marked as a draft. */
export function Legal(props: { doc: LegalDoc }) {
  const { doc } = props;
  return (
    <>
      <PageHead title={doc.title} size="headline" lede={doc.intro} />
      <Band>
        <div className="grid max-w-[68ch] gap-8">
          <Alert variant="info" role="note">
            <Info aria-hidden="true" />
            <AlertDescription>{LEGAL_DRAFT_NOTICE}</AlertDescription>
          </Alert>
          {doc.sections.map((section) => (
            <section key={section.heading} className="grid gap-3">
              <h2 className="text-title">{section.heading}</h2>
              {section.paragraphs.map((text) => (
                <p key={text}>{text}</p>
              ))}
            </section>
          ))}
        </div>
      </Band>
    </>
  );
}
