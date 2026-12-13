import { Screen } from '../components/Screen';
import { clubCopy } from './copy';
import { CodeStep, EmailStep, SignInStatus } from './SignInSteps';
import { useSignIn } from './useSignIn';

const copy = clubCopy.signIn;

/**
 * Email → the code from the email → signed in. Then the account's clubs sync (those on the
 * phone and those it hasn't got yet, such as a club its admin set up on the web). The
 * code's length depends on the challenge (emailCodeRules): a new account's code and a
 * sign-in code differ.
 */
export function SignInScreen({ onDone }: { onDone: () => void }) {
  const signIn = useSignIn(onDone);
  return (
    <Screen title={copy.title} description={copy.intro}>
      {signIn.challenge === null ? (
        <EmailStep signIn={signIn} />
      ) : (
        <CodeStep signIn={signIn} challenge={signIn.challenge} />
      )}
      <SignInStatus signIn={signIn} />
    </Screen>
  );
}
