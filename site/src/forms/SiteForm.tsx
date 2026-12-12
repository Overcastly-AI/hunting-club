// The <form> the site's forms share, drawn at build time (no hydration). The self-hosted script
// (./forms.ts) checks and sends them.
import { HONEYPOT_FIELD, type SiteFormKind } from '@huntclub/shared/siteForms';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import { SITE_FORMS_URL } from '../endpoints';
import { fieldId } from './fields';
import {
  FORM_DONE_ATTR,
  FORM_ENDPOINT_ATTR,
  FORM_FIELDS_ATTR,
  FORM_KIND_ATTR,
  FORM_STATUS_ATTR,
} from './forms';

/**
 * A field people never see or reach (no tab stop, hidden from screen readers): only a bot fills
 * it, and the Lambda then stores nothing.
 */
function Honeypot(props: { form: string }) {
  const id = fieldId(props.form, HONEYPOT_FIELD);
  return (
    <div aria-hidden="true" className="hidden">
      <label htmlFor={id}>Leave this empty</label>
      <input id={id} type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" />
    </div>
  );
}

/** The <form> both forms share: the fields, the live status line and the sent line. */
export function SiteForm(props: {
  id: string;
  kind: SiteFormKind;
  label: string;
  done: string;
  /** The footer's short form: fields closer together. */
  compact?: boolean;
  children: ReactNode;
}) {
  return (
    <form
      id={props.id}
      aria-label={props.label}
      method="post"
      noValidate
      {...{ [FORM_KIND_ATTR]: props.kind, [FORM_ENDPOINT_ATTR]: SITE_FORMS_URL }}
    >
      <div className={props.compact ? 'grid gap-3' : 'grid gap-6'} {...{ [FORM_FIELDS_ATTR]: '' }}>
        {props.children}
        <Honeypot form={props.id} />
      </div>
      <p
        role="status"
        className="mt-3 text-muted-foreground empty:hidden"
        {...{ [FORM_STATUS_ATTR]: '' }}
      />
      <p tabIndex={-1} hidden className={cn('text-title', focusRing)} {...{ [FORM_DONE_ATTR]: '' }}>
        {props.done}
      </p>
    </form>
  );
}
