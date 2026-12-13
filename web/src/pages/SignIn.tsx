import {
  type ClubSession,
  BETA_SIGNUP_PATH,
  JOIN_BETA_LABEL,
  signInCopy as copy,
} from '@huntclub/shared';
import { Button } from '@huntclub/ui/components/button';
import { Card } from '@huntclub/ui/components/card';
import { Separator } from '@huntclub/ui/components/separator';
import { focusRing } from '@huntclub/ui/lib/styles';
import { cn } from '@huntclub/ui/lib/utils';
import { useId } from 'react';
import { LegalSentence } from '../components/LegalSentence';
import { usePageHeadingFocus } from '../components/Page';
import { Brand } from '../shell/PublicShell';
import { fieldParts, SignInForm, SignInMessages } from './SignInForms';
import { SignInMap } from './SignInMap';
import { useSignIn } from './useSignIn';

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
  const state = useSignIn(props.session, props.onSignedIn, props.notice);
  const { challenge } = state;
  const heading = usePageHeadingFocus();
  const field = fieldParts(useId(), state);
  return (
    <div data-slot="sign-in" className="min-h-svh bg-background lg:flex lg:h-svh">
      <section
        aria-labelledby="sign-in-title"
        className="relative px-4 pb-6 lg:grid lg:w-column lg:flex-none lg:place-items-center lg:p-8"
      >
        <Brand className="justify-center pt-5 lg:absolute lg:top-7 lg:left-8 lg:pt-0" />
        <Card className="mx-auto mt-10 w-full max-w-form gap-6 p-6 lg:mt-0 lg:w-phone lg:max-w-none lg:border-0 lg:bg-transparent lg:p-0">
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
          <SignInForm state={state} field={field} />
          <SignInMessages state={state} />
          <Separator />
          <FreeApp />
        </Card>
        <LegalSentence
          sentence={copy.agreement}
          className="mt-6 text-center lg:absolute lg:bottom-6 lg:left-8 lg:mt-0 lg:text-left"
        />
      </section>
      <SignInMap />
    </div>
  );
}

/** A hunter with no club gets the free app, which needs no account; or joins the beta. */
function FreeApp() {
  return (
    <div className="grid justify-items-start gap-2">
      <p className="m-0 text-label font-normal text-muted-foreground">{copy.freeApp}</p>
      <Button asChild variant="link" className="h-auto px-0">
        <a href={BETA_SIGNUP_PATH}>{JOIN_BETA_LABEL}</a>
      </Button>
    </div>
  );
}
