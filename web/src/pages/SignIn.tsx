import {
  type ClubSession,
  type CodeChallenge,
  CognitoAuthError,
  DOWNLOAD_PATH,
  emailCodeRules,
  GET_APP_LABEL,
  isPlausibleEmail,
  LEGAL_PATHS,
  RESEND_CODE_COOLDOWN_SECONDS,
  signInCopy as copy,
} from '@huntclub/shared';
import { useCodeEntry } from '@huntclub/shared/useCodeEntry';
import { useCooldown } from '@huntclub/shared/useCooldown';
import { Button } from '@huntclub/ui/components/button';
import { Card } from '@huntclub/ui/components/card';
import { Field, FieldDescription, FieldLabel } from '@huntclub/ui/components/field';
import { Input } from '@huntclub/ui/components/input';
import { Separator } from '@huntclub/ui/components/separator';
import { focusRing, hudSurface } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { CircleAlert, Map as MapIcon } from 'lucide-react';
import { useId, useState, type ClipboardEvent, type FormEvent, type ReactNode } from 'react';
import { usePageHeadingFocus } from '../components/Page';
import { ClubMap } from '../map/ClubMap';
import { useBasemap } from '../map/basemap';
import { SAMPLE_PACK } from '@huntclub/shared/sample';
import { SAMPLE_PLAN } from '../map/sampleProperty';
import { Brand } from '../shell/PublicShell';

type Busy = null | 'send' | 'resend' | 'confirm';

/** The chip on the map beside the form: nobody is signed in, so it is a made-up club. */
export const SAMPLE_CAPTION = 'Sample club map';
/** Room the chip takes along the map's bottom edge (16 from the edge, 28 tall), kept clear of the property. */
const SAMPLE_CHIP_ROOM = 44;

/** Privacy and Terms under the form: 13 muted, each a 48 px target on touch. */
const legalLink = cn(
  'relative hit rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline',
  focusRing,
);

/**
 * Email, then the code from that email (the shared sign-in client). No passwords. Submit
 * stays enabled; input is checked on submit and problems show under the field.
 * Redesign spec 6.3: on a desktop, the form in a 560 px column beside the sample club's map (in
 * an inset, the aerial dimmed); on a phone or tablet, the form alone in a Card on the page.
 */
export function SignIn(props: {
  session: ClubSession;
  onSignedIn: (email: string) => void;
  /** Shown once on arrival, e.g. "Your session expired. Sign in again." */
  notice?: string;
}) {
  const { session, onSignedIn } = props;
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState<CodeChallenge | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(props.notice ?? null);
  const [busy, setBusy] = useState<Busy>(null);
  const cooldown = useCooldown(RESEND_CODE_COOLDOWN_SECONDS);
  const heading = usePageHeadingFocus();
  const id = useId();
  // The sample's aerial, read as My club reads a club's pack; the plain ground until it loads.
  const basemap = useBasemap(SAMPLE_PACK);

  async function run(kind: Exclude<Busy, null>, step: () => Promise<void>) {
    if (busy) return;
    setBusy(kind);
    // One message at a time: a new attempt clears the last one.
    setFieldError(null);
    setError(null);
    setNotice(null);
    try {
      await step();
    } catch (e) {
      setError(copy.errors[e instanceof CognitoAuthError ? e.code : 'unknown']);
    } finally {
      setBusy(null);
    }
  }

  const sendCode = (e: FormEvent) => {
    e.preventDefault();
    if (!isPlausibleEmail(email)) {
      setError(null);
      setNotice(null);
      setFieldError(copy.errors.invalid_email);
      return;
    }
    setFieldError(null);
    void run('send', async () => {
      setChallenge(await session.requestCode(email.trim()));
      cooldown.start();
    });
  };

  const resend = () => {
    if (!challenge || cooldown.remaining > 0) return;
    void run('resend', async () => {
      setChallenge(await session.requestCode(challenge.email));
      cooldown.start();
      entry.clear();
      setNotice(copy.resent);
    });
  };

  // Digits only, sent as soon as the last one lands, one confirm at a time (shared with the app).
  const entry = useCodeEntry({
    maxLength: challenge ? emailCodeRules(challenge.kind).length : undefined,
    confirm: (value) => {
      if (!challenge) return Promise.resolve();
      setFieldError(null);
      return run('confirm', async () => {
        await session.confirmCode(challenge, value);
        onSignedIn(challenge.email);
      });
    },
    incomplete: () => {
      if (!challenge) return;
      setError(null);
      setNotice(null);
      setFieldError(copy.codeIncomplete(challenge.kind));
    },
  });

  const confirm = (e: FormEvent) => {
    e.preventDefault();
    entry.submit();
  };

  /**
   * A paste is read whole (spaces and dashes dropped) rather than cut at maxlength first:
   * a code with one digit too many is refused on submit, never silently shortened.
   */
  const pasteCode = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    entry.change(e.clipboardData.getData('text'));
  };

  const otherEmail = () => {
    setChallenge(null);
    entry.clear();
    setFieldError(null);
    setError(null);
    setNotice(null);
  };

  const fieldId = `${id}-field`;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [challenge ? hintId : null, fieldError ? errorId : null]
    .filter(Boolean)
    .join(' ');
  /** What the field says about itself: its hint and, after a submit, what is wrong. */
  const fieldNotes = (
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
  const fieldA11y = {
    id: fieldId,
    'aria-invalid': fieldError ? true : undefined,
    'aria-describedby': describedBy || undefined,
  };

  return (
    <div data-slot="sign-in" className="min-h-svh bg-background lg:flex lg:h-svh">
      <section
        aria-labelledby="sign-in-title"
        className="relative px-4 pb-6 lg:grid lg:w-[560px] lg:flex-none lg:place-items-center lg:p-8"
      >
        <Brand className="justify-center pt-5 lg:absolute lg:top-7 lg:left-8 lg:pt-0" />
        <Card className="mx-auto mt-10 w-full max-w-[440px] gap-6 p-6 lg:mt-0 lg:w-[360px] lg:max-w-none lg:border-0 lg:bg-transparent lg:p-0">
          <div>
            <h1
              id="sign-in-title"
              ref={heading}
              tabIndex={-1}
              className={cn('m-0 rounded-sm text-page-title', focusRing)}
            >
              {challenge ? copy.checkEmail : copy.title}
            </h1>
            <p className="m-0 mt-1.5 text-body text-muted-foreground">
              {challenge ? copy.codeSent(challenge.email) : copy.intro}
            </p>
          </div>
          {challenge === null ? (
            <form className="grid gap-6" onSubmit={sendCode} noValidate>
              <Field>
                <FieldLabel htmlFor={fieldId}>{copy.email}</FieldLabel>
                <Input
                  {...fieldA11y}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder={copy.emailPlaceholder}
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                {fieldNotes}
              </Field>
              <Button size="lg" className="w-full" type="submit" aria-busy={busy === 'send'}>
                {busy === 'send' ? copy.sending : copy.sendCode}
              </Button>
            </form>
          ) : (
            <form className="grid gap-6" onSubmit={confirm} noValidate>
              <Field>
                <FieldLabel htmlFor={fieldId}>{copy.code(challenge.kind)}</FieldLabel>
                {/* One field, not a slot per digit: the code fills from the email (one-time-code). */}
                <Input
                  {...fieldA11y}
                  className="h-11 text-center text-stat tracking-[0.3em] touch:h-12"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={emailCodeRules(challenge.kind).length}
                  required
                  value={entry.code}
                  onChange={(e) => entry.change(e.target.value)}
                  onPaste={pasteCode}
                />
                {fieldNotes}
              </Field>
              <div className="grid gap-2">
                <Button size="lg" className="w-full" type="submit" aria-busy={busy === 'confirm'}>
                  {busy === 'confirm' ? copy.signingIn : copy.confirm}
                </Button>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="-ml-3"
                    disabled={busy !== null}
                    onClick={otherEmail}
                  >
                    {copy.useOtherEmail}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="-mr-3 tabular-nums"
                    disabled={busy !== null || cooldown.remaining > 0}
                    onClick={resend}
                  >
                    {busy === 'resend'
                      ? copy.sending
                      : cooldown.remaining > 0
                        ? copy.resendIn(cooldown.remaining)
                        : copy.resend}
                  </Button>
                </div>
              </div>
            </form>
          )}
          {notice ? <Message role="status">{notice}</Message> : null}
          {error ? (
            <Message role="alert" tone="destructive">
              {error}
            </Message>
          ) : null}
          <Separator />
          <div className="grid justify-items-start gap-2">
            <p className="m-0 text-label font-normal text-muted-foreground">{copy.freeApp}</p>
            <Button asChild variant="link" className="h-auto px-0">
              <a href={DOWNLOAD_PATH}>{GET_APP_LABEL}</a>
            </Button>
          </div>
        </Card>
        <p className="m-0 mt-6 flex justify-center gap-1.5 text-small text-muted-foreground lg:absolute lg:bottom-6 lg:left-8 lg:mt-0">
          <a className={legalLink} href={LEGAL_PATHS.terms}>
            Terms
          </a>
          <span aria-hidden="true">·</span>
          <a className={legalLink} href={LEGAL_PATHS.privacy}>
            Privacy
          </a>
        </p>
      </section>
      {/* The map's scale and credit line rides above the chip (16 from the edge, 28 tall: 44). */}
      <div className="relative m-2 hidden min-w-0 flex-1 overflow-hidden rounded-xl border border-border bg-background [--map-footer-lift:calc(var(--spacing)*11)] lg:block">
        <ClubMap
          className="absolute inset-0"
          backdrop
          {...SAMPLE_PLAN}
          compact
          basemap={basemap}
          label={`${SAMPLE_CAPTION}: a property line with two areas and three stands.`}
          insets={{ bottom: SAMPLE_CHIP_ROOM }}
        />
        <p
          aria-hidden="true"
          className={cn(
            'absolute bottom-4 left-4 m-0 flex h-7 items-center gap-1.5 rounded-full px-2.5 text-badge [&_svg]:size-3.5',
            hudSurface,
          )}
        >
          <MapIcon aria-hidden />
          {SAMPLE_CAPTION}
        </p>
      </div>
    </div>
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
