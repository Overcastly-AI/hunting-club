// The beta list sign-up, one component in two sizes (the download page's, and the footer's short
// one). One schema (WaitlistSignupSchema) checks both, here and in the Lambda.
import {
  FORM_SOURCE_FIELD,
  type FormSource,
  RADIO_ANSWERS,
  SITE_FORM_COPY,
  WAITLIST_ROLES,
  WAITLIST_STATES,
  type WaitlistRole,
} from '@huntclub/shared/siteForms';
import { Button } from '@huntclub/ui/components/button';
import { NativeSelect, NativeSelectOption } from '@huntclub/ui/components/native-select';
import { Choices, Consent, described, EmailField, TextField } from './fields';
import { SiteForm } from './SiteForm';

/** The download page's beta list form, or the footer's short one (email and the box). */
export type WaitlistVariant = 'full' | 'short';

/** The beta list form's name for a screen reader, unless a page gives one of its own. */
export const WAITLIST_FORM_LABEL = 'Join the beta list';

/** What the beta list is for, over the whole form (the download and home pages). */
export const BETA_LIST_LEDE =
  "Leave your email and we'll tell you when the beta opens and when the app is in the App Store.";

/** The download page's fields: the email, who you are, whether you have a radio, your state. */
function FullWaitlistFields(props: { form: string; anchor?: string; role?: WaitlistRole }) {
  const { form } = props;
  return (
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
      <TextField form={form} name="state" label="State (optional)" className="max-w-hint">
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
  );
}

/** The footer's fields: the email and the box. */
function ShortWaitlistFields(props: { form: string }) {
  return (
    <>
      <EmailField form={props.form} label="Email" className="max-w-phone" />
      <Consent form={props.form} />
      <div>
        {/* The page's own orange button stays the one orange: this one is outlined. */}
        <Button type="submit" size="lg" variant="outline">
          Join the beta list
        </Button>
      </div>
    </>
  );
}

/** The beta list form's options (see WaitlistForm). */
export interface WaitlistFormProps {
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
  /**
   * The page it is on, sent in a hidden field so the site's visit counts can count the sign-up
   * for that page (launch order S9; only the page, never the sign-up). None on other pages.
   */
  source?: FormSource;
}

/**
 * The beta list sign-up. `full` (the download page): the email, who you are, whether you have a
 * radio, your state and the box. `short` (the footer): the email and the box.
 */
export function WaitlistForm(props: WaitlistFormProps) {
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
        <FullWaitlistFields form={form} anchor={props.anchor} role={props.role} />
      ) : (
        <ShortWaitlistFields form={form} />
      )}
      {props.source ? <input type="hidden" name={FORM_SOURCE_FIELD} value={props.source} /> : null}
    </SiteForm>
  );
}
