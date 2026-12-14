import { focusOnArrival, watchInput } from '@huntclub/ui/lib/focus';
import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { PageHeader, type DescriptionLines } from './PageHeader';

/** True until the first page heading of this page load has mounted. */
let firstHeading = true;

/**
 * The page heading's ref: it takes focus when the page opens after a route change (or
 * sign-in, or sign-out), so keyboard and screen-reader users land on the new page instead of
 * staying on the old link. The first page of a load keeps focus at the top of the document,
 * where the skip link is (and no ring is drawn on arrival). After a click or tap the heading's
 * ring stays hidden; after a key press it shows (`focusOnArrival`).
 */
export function usePageHeadingFocus(): RefObject<HTMLHeadingElement | null> {
  const heading = useRef<HTMLHeadingElement>(null);
  const done = useRef(false);
  // A layout effect: focus lands in the commit that shows the page. A passive effect can run
  // after the page is already usable (a slow commit yields first), and would then take focus
  // from a field someone just went to.
  useLayoutEffect(() => {
    // Once per mount, also under StrictMode's second effect run.
    if (done.current) return;
    done.current = true;
    watchInput(document);
    if (firstHeading) {
      firstHeading = false;
      return;
    }
    if (heading.current) focusOnArrival(heading.current);
  }, []);
  return heading;
}

/** A page: a section named by its PageHeader, whose heading takes focus on arrival. */
export function Page(props: {
  title: ReactNode;
  description?: ReactNode;
  descriptionLines?: DescriptionLines;
  actions?: ReactNode;
  status?: ReactNode;
  back?: { href: string; label: string };
  children?: ReactNode;
}) {
  const { children, ...header } = props;
  const id = useId();
  const heading = usePageHeadingFocus();
  return (
    <section aria-labelledby={id}>
      <PageHeader {...header} titleId={id} titleRef={heading} />
      {children}
    </section>
  );
}
