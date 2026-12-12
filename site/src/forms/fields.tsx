// The site forms' fields, drawn at build time (no hydration). Kit fields and tokens only; every
// choice and the box are native inputs inside 48 px rows, so they work by touch with gloves on.
import { SITE_FORM_COPY, SITE_FORM_LIMITS } from '@huntclub/shared/siteForms';
import { Input } from '@huntclub/ui/components/input';
import { Label } from '@huntclub/ui/components/label';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import { FORM_ERROR_ATTR } from './forms';

/** A field's id, unique on the page (the footer's form and the page's can both be there). */
export const fieldId = (form: string, name: string) => `${form}-${name}`;

/** A field's error line: empty and hidden until the script finds a problem. */
function Problem(props: { form: string; name: string }) {
  return (
    <p
      id={`${fieldId(props.form, props.name)}-error`}
      role="alert"
      hidden
      className="m-0 text-small text-destructive"
      {...{ [FORM_ERROR_ATTR]: props.name }}
    />
  );
}

export const described = (form: string, name: string) => `${fieldId(form, name)}-error`;

/** A labelled text field (Input or Textarea) and its error line. */
export function TextField(props: {
  form: string;
  name: string;
  label: string;
  children: (id: string) => ReactNode;
  className?: string;
  /** The field's own id instead of the form's (a link's #fragment lands on it). */
  id?: string;
}) {
  const id = props.id ?? fieldId(props.form, props.name);
  return (
    <div className={cn('grid gap-2', props.className)}>
      <Label htmlFor={id}>{props.label}</Label>
      {props.children(id)}
      <Problem form={props.form} name={props.name} />
    </div>
  );
}

/**
 * One question with a few answers: native radios, each answer its own 48 px row with a hairline
 * edge that turns to the foreground when chosen. Optional: no answer is fine. `chosen` is the
 * answer already ticked when the page loads (the visitor can change it).
 */
export function Choices(props: {
  form: string;
  name: string;
  legend: string;
  choices: Readonly<Record<string, string>>;
  chosen?: string;
}) {
  return (
    <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
      <legend className="mb-2 text-label">{props.legend}</legend>
      <div className="flex flex-wrap gap-2">
        {Object.entries(props.choices).map(([value, label]) => (
          <label
            key={value}
            className={cn(
              'flex min-h-hit cursor-pointer items-center gap-3 rounded-md border border-border px-4 text-body has-checked:border-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring',
            )}
          >
            <input
              type="radio"
              name={props.name}
              value={value}
              defaultChecked={value === props.chosen}
              aria-describedby={described(props.form, props.name)}
              className="size-check shrink-0 accent-foreground outline-none"
            />
            {label}
          </label>
        ))}
      </div>
      <Problem form={props.form} name={props.name} />
    </fieldset>
  );
}

/** The box that must be ticked to join the list: unticked by default. */
export function Consent(props: { form: string }) {
  const id = fieldId(props.form, 'consent');
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="flex min-h-hit cursor-pointer items-center gap-3 text-body">
        <input
          id={id}
          type="checkbox"
          name="consent"
          value="yes"
          required
          aria-describedby={described(props.form, 'consent')}
          className={cn('size-check shrink-0 accent-foreground', focusRing)}
        />
        {SITE_FORM_COPY.consent}
      </label>
      <Problem form={props.form} name="consent" />
    </div>
  );
}

/** The email field: the browser's own keyboard and autofill for an address. */
export function EmailField(props: {
  form: string;
  label: string;
  className?: string;
  id?: string;
}) {
  return (
    <TextField
      form={props.form}
      name="email"
      label={props.label}
      className={props.className}
      id={props.id}
    >
      {(id) => (
        <Input
          id={id}
          type="email"
          name="email"
          required
          autoComplete="email"
          inputMode="email"
          maxLength={SITE_FORM_LIMITS.emailMax}
          // Landed on by a #fragment: clear of the sticky header, with the section's heading.
          className="scroll-mt-40"
          aria-describedby={described(props.form, 'email')}
        />
      )}
    </TextField>
  );
}
