// The site's forms, drawn at build time (no hydration): the beta list sign-up, one component in
// two sizes (the download page's, and the footer's short one), and the contact form. The
// self-hosted script (./forms.ts) checks and sends them. Kit fields and tokens only; every
// choice and the box are native inputs inside 48 px rows, so they work by touch with gloves on.
import type { CloudEnvironment } from '@huntclub/shared/cloud';
import { CLOUD_ENVIRONMENTS } from '@huntclub/shared/cloud';
import {
  HONEYPOT_FIELD,
  RADIO_ANSWERS,
  SITE_FORM_COPY,
  SITE_FORM_LIMITS,
  type SiteFormKind,
  WAITLIST_ROLES,
  WAITLIST_STATES,
  type WaitlistRole,
} from '@huntclub/shared/siteForms';
import { Button } from '@huntclub/ui/components/button';
import { Input } from '@huntclub/ui/components/input';
import { Label } from '@huntclub/ui/components/label';
import { NativeSelect, NativeSelectOption } from '@huntclub/ui/components/native-select';
import { Textarea } from '@huntclub/ui/components/textarea';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import type { ReactNode } from 'react';
import {
  FORM_DONE_ATTR,
  FORM_ENDPOINT_ATTR,
  FORM_ERROR_ATTR,
  FORM_FIELDS_ATTR,
  FORM_KIND_ATTR,
  FORM_STATUS_ATTR,
} from './forms';

/**
 * Where the forms send (the site is served from dev so far, like SITE_ORIGIN): the site-forms
 * Function URL listed in CLOUD_ENVIRONMENTS. An environment without one gets forms that say they
 * are not open yet.
 */
export const SITE_FORMS_URL = (CLOUD_ENVIRONMENTS.dev as CloudEnvironment).siteFormsUrl ?? '';

/** The download page's beta list form, or the footer's short one (email and the box). */
export type WaitlistVariant = 'full' | 'short';

/** A field's id, unique on the page (the footer's form and the page's can both be there). */
const fieldId = (form: string, name: string) => `${form}-${name}`;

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

const described = (form: string, name: string) => `${fieldId(form, name)}-error`;

/** A labelled text field (Input or Textarea) and its error line. */
function TextField(props: {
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
function Choices(props: {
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
function Consent(props: { form: string }) {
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
function SiteForm(props: {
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

/** The email field: the browser's own keyboard and autofill for an address. */
function EmailField(props: { form: string; label: string; className?: string; id?: string }) {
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

/** The beta list form's name for a screen reader, unless a page gives one of its own. */
export const WAITLIST_FORM_LABEL = 'Join the beta list';

/**
 * The beta list sign-up. `full` (the download page): the email, who you are, whether you have a
 * radio, your state and the box. `short` (the footer): the email and the box. One schema
 * (WaitlistSignupSchema) checks both, here and in the Lambda.
 */
export function WaitlistForm(props: {
  variant: WaitlistVariant;
  /**
   * The email field's id, so a link to `#<anchor>` lands in it: the browser scrolls to it and
   * puts the cursor there, with no script (the download page's BETA_ANCHOR).
   */
  anchor?: string;
  /** "I am a", already answered (the clubs page's forms: "Club admin or president"). */
  role?: WaitlistRole;
  /** Where on the page, when it has more than one full form: keeps ids and names apart. */
  place?: string;
  /** The form's name for a screen reader, when the page has more than one. */
  label?: string;
}) {
  const form = ['waitlist', props.variant, props.place].filter(Boolean).join('-');
  const full = props.variant === 'full';
  return (
    <SiteForm
      id={form}
      kind="waitlist"
      label={props.label ?? WAITLIST_FORM_LABEL}
      done={SITE_FORM_COPY.waitlistDone}
      compact={!full}
    >
      {full ? (
        <>
          <EmailField form={form} label="Email" id={props.anchor} />
          <Choices
            form={form}
            name="role"
            legend="I am a"
            choices={WAITLIST_ROLES}
            chosen={props.role}
          />
          <Choices
            form={form}
            name="radio"
            legend="Do you own a Meshtastic radio?"
            choices={RADIO_ANSWERS}
          />
          <TextField form={form} name="state" label="State (optional)" className="max-w-xs">
            {(id) => (
              <NativeSelect
                id={id}
                name="state"
                defaultValue=""
                autoComplete="address-level1"
                aria-describedby={described(form, 'state')}
              >
                <NativeSelectOption value="">Choose a state</NativeSelectOption>
                {Object.entries(WAITLIST_STATES).map(([code, name]) => (
                  <NativeSelectOption key={code} value={code}>
                    {name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
          </TextField>
          <Consent form={form} />
          <div>
            <Button type="submit" size="lg">
              Join the beta list
            </Button>
          </div>
        </>
      ) : (
        <>
          <EmailField form={form} label="Email" className="max-w-sm" />
          <Consent form={form} />
          <div>
            {/* The page's own orange button stays the one orange: this one is outlined. */}
            <Button type="submit" size="lg" variant="outline">
              Join the beta list
            </Button>
          </div>
        </>
      )}
    </SiteForm>
  );
}

/** The contact page's form: name, email and message. */
export function ContactForm() {
  const form = 'contact';
  return (
    <SiteForm id={form} kind="contact" label="Send a message" done={SITE_FORM_COPY.contactDone}>
      <TextField form={form} name="name" label="Name">
        {(id) => (
          <Input
            id={id}
            name="name"
            required
            autoComplete="name"
            maxLength={SITE_FORM_LIMITS.nameMax}
            aria-describedby={described(form, 'name')}
          />
        )}
      </TextField>
      <EmailField form={form} label="Email" />
      <TextField form={form} name="message" label="Message">
        {(id) => (
          <Textarea
            id={id}
            name="message"
            required
            rows={6}
            maxLength={SITE_FORM_LIMITS.messageMax}
            aria-describedby={described(form, 'message')}
          />
        )}
      </TextField>
      <div>
        <Button type="submit" size="lg">
          Send message
        </Button>
      </div>
    </SiteForm>
  );
}
