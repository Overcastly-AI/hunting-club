import { FirstRunHeader } from '../components/FirstRunHeader';
import { Screen } from '../components/Screen';
import { clubCopy } from './copy';
import { CodeStep, EmailStep, SignInStatus } from './SignInSteps';
import { useSignIn } from './useSignIn';

const copy = clubCopy.signIn;

/**
 * The mark and the app's name over the mark's contours, the title and who it is for (a hunter on
 * the radio needs no account), then email → the code from the email → signed in. Then the account's clubs sync (those on the
 * phone and those it hasn't got yet, such as a club its admin set up on the web). The
 * code's length depends on the challenge (emailCodeRules): a new account's code and a
 * sign-in code differ.
 */
export function SignInScreen({ onDone }: { onDone: () => void }) {
  const signIn = useSignIn(onDone);
  return (
    <Screen header={<FirstRunHeader />} title={copy.title} description={copy.reassurance}>
      {signIn.challenge === null ? (
        <EmailStep signIn={signIn} />
      ) : (
        <CodeStep signIn={signIn} challenge={signIn.challenge} />
      )}
      <SignInStatus signIn={signIn} />
    </Screen>
  );
}
