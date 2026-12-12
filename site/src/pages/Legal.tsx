import { effectiveLine, type LegalDoc } from '@huntclub/shared';
import { Band, PageHead } from '../layout';

/** Privacy or Terms, from the shared copy (@huntclub/shared legal), under its version line. */
export function Legal(props: { doc: LegalDoc }) {
  const { doc } = props;
  return (
    <>
      <PageHead title={doc.title} size="headline" lede={doc.intro} />
      <Band>
        <div className="grid max-w-[68ch] gap-8">
          <p className="m-0 text-label text-muted-foreground">{effectiveLine(doc)}</p>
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
