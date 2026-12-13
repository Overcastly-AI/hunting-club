// The sign-in page's two forms (the email, then the code from that email) and the lines under them.
import { type CodeChallenge, emailCodeRules, signInCopy as copy } from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Field, FieldDescription, FieldLabel } from '@huntclub/ui/components/field';
import { Input } from '@huntclub/ui/components/input';
import { cn } from '@huntclub/ui/lib/utils';
import { CircleAlert } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import type { useSignIn } from './useSignIn';

type SignInState = ReturnType<typeof useSignIn>;

/** The one field's id and what describes it, and the notes under it. */
interface FieldParts {
  a11y: { id: string; 'aria-invalid': boolean | undefined; 'aria-describedby': string | undefined };
  notes: ReactNode;
}

/** What the field says about itself: its hint and, after a submit, what is wrong. */
export function fieldParts(id: string, state: SignInState): FieldParts {
  const { challenge } = state;
  const { fieldError } = state.messages;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [challenge ? hintId : null, fieldError ? errorId : null]
    .filter(Boolean)
    .join(' ');
  const notes = (
    <>
      {challenge ? (
        <FieldDescription id={hintId}>{copy.codeHelp(challenge.kind)}</FieldDescription>
      ) : null}
      {fieldError ? (
        <p id={errorId} className="m-0 flex items-start gap-1.5 text-small text-destructive">
          <CircleAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {fieldError}
        </p>
      ) : null}
    </>
  );
  const a11y = {
    id: `${id}-field`,
    'aria-invalid': fieldError ? true : undefined,
    'aria-describedby': describedBy || undefined,
  };
  return { a11y, notes };
}

/**
 * The step's form: the email, or the code from that email. One form and one field for both, so
 * the field keeps its place (and focus) from one step to the next.
 */
export function SignInForm(props: { state: SignInState; field: FieldParts }) {
  const { state, field } = props;
  const { challenge } = state;
  return (
    <form
      className="grid gap-6"
      onSubmit={challenge ? state.entry.confirm : state.sendCode}
      noValidate
    >
      <Field>
        <FieldLabel htmlFor={field.a11y.id}>
          {challenge ? copy.code(challenge.kind) : copy.email}
        </FieldLabel>
        {/* One field, not a slot per digit: the code fills from the email (one-time-code). */}
        <Input
          {...field.a11y}
          {...(challenge ? codeInput(state, challenge) : emailInput(state))}
          required
        />
        {field.notes}
      </Field>
      {challenge ? (
        <div className="grid gap-2">
          <Button size="lg" className="w-full" type="submit" aria-busy={state.busy === 'confirm'}>
            {state.busy === 'confirm' ? copy.signingIn : copy.confirm}
          </Button>
          <CodeActions state={state} />
        </div>
      ) : (
        <Button size="lg" className="w-full" type="submit" aria-busy={state.busy === 'send'}>
          {state.busy === 'send' ? copy.sending : copy.sendCode}
        </Button>
      )}
    </form>
  );
}

/** The field for the email. */
const emailInput = (state: SignInState): ComponentProps<'input'> => ({
  type: 'email',
  inputMode: 'email',
  autoComplete: 'email',
  autoCapitalize: 'none',
  spellCheck: false,
  placeholder: copy.emailPlaceholder,
  value: state.email,
  onChange: (e) => state.setEmail(e.target.value),
});

/** The field for the code: digits only, as long as the code (a long paste is never cut). */
const codeInput = (state: SignInState, challenge: CodeChallenge): ComponentProps<'input'> => ({
  className: 'h-11 text-center text-code touch:h-12',
  inputMode: 'numeric',
  autoComplete: 'one-time-code',
  maxLength: emailCodeRules(challenge.kind).length,
  value: state.entry.code,
  onChange: (e) => state.entry.change(e.target.value),
  onPaste: state.entry.paste,
});

/** Under Confirm: back to another email, and a new code once the cooldown has run. */
function CodeActions(props: { state: SignInState }) {
  const { busy, cooldown } = props.state;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-3"
        disabled={busy !== null}
        onClick={props.state.otherEmail}
      >
        {copy.useOtherEmail}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="-mr-3 tabular-nums"
        disabled={busy !== null || cooldown.remaining > 0}
        onClick={props.state.resend}
      >
        {busy === 'resend'
          ? copy.sending
          : cooldown.remaining > 0
            ? copy.resendIn(cooldown.remaining)
            : copy.resend}
      </Button>
    </div>
  );
}

/** The lines under the form: a notice (muted) and what went wrong (destructive), announced. */
export function SignInMessages(props: { state: SignInState }) {
  const { notice, error } = props.state.messages;
  return (
    <>
      {notice ? <Message role="status">{notice}</Message> : null}
      {error ? (
        <Message role="alert" tone="destructive">
          {error}
        </Message>
      ) : null}
    </>
  );
}

/** A line under the form: a notice (muted) or what went wrong (destructive), announced. */
function Message(props: { role: 'status' | 'alert'; tone?: 'destructive'; children: ReactNode }) {
  return (
    <p
      role={props.role}
      className={cn('m-0 text-small', props.tone ? 'text-destructive' : 'text-muted-foreground')}
    >
      {props.children}
    </p>
  );
}
