// A band of a page given to the full beta list form: its name as the heading, one line on what the
// list is for, and the form beside it on a desktop (under it on a phone). The home, download,
// features, clubs and pricing pages each have one or two (launch orders S4 and S9).
import type { FormSource } from '@huntclub/shared/siteForms';
import type { ReactNode } from 'react';
import { Band, SectionHead } from '../layout';
import { WAITLIST_FORM_LABEL, WaitlistForm, type WaitlistFormProps } from './WaitlistForm';

export function SignUpBand(
  props: Omit<WaitlistFormProps, 'variant' | 'source'> & {
    /** What the list is for, under the heading. */
    lede: ReactNode;
    /** The page it is on (every page with a band is one of FORM_SOURCES). */
    source: FormSource;
    /** The band's id, when a link lands on it. */
    id?: string;
  },
) {
  const { lede, id, ...form } = props;
  return (
    <Band id={id} wrapClassName="grid items-start gap-8 lg:grid-cols-2 lg:gap-12">
      <SectionHead title={form.label ?? WAITLIST_FORM_LABEL} lede={lede} />
      <WaitlistForm variant="full" {...form} />
    </Band>
  );
}
