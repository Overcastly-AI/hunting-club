import { LogIn, Mail, RefreshCw } from 'lucide-react-native';
import { Text } from 'react-native';

import { LegalAgreement } from '../about/LegalAgreement';
import { makeUiStyles, uiText } from '../theme';
import { Alert, Button, TextField } from '../ui';
import { clubCopy } from './copy';
import type { SignIn } from './useSignIn';

const copy = clubCopy.signIn;

/** The first step: the email to send a code to. */
export function EmailStep({ signIn }: { signIn: SignIn }) {
  const { email, setEmail, emailReady, busy, sendCode } = signIn;
  return (
    <>
      <TextField
        label={copy.email}
        placeholder={copy.emailPlaceholder}
        value={email}
        onChangeText={setEmail}
        {...(emailReady ? {} : { description: copy.emailNeeded })}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="send"
        onSubmitEditing={() => {
          if (emailReady && busy === null) void sendCode();
        }}
      />
      {/* The first-run call to action: 52 tall, full width, orange once the email is plausible. */}
      <Button
        variant="default"
        size="cta"
        icon={Mail}
        label={busy === 'send' ? copy.sending : copy.sendCode}
        loading={busy === 'send'}
        disabled={busy === null && !emailReady}
        onPress={() => void sendCode()}
      />
      <LegalAgreement sentence={copy.agreement} />
    </>
  );
}

/** The second step: the code from the email, Resend once the wait is over, or another email. */
export function CodeStep({
  signIn,
  challenge,
}: {
  signIn: SignIn;
  challenge: NonNullable<SignIn['challenge']>;
}) {
  const styles = useStyles();
  const { busy, entry } = signIn;
  return (
    <>
      <Text style={styles.body}>{copy.codeSent(challenge.email)}</Text>
      <TextField
        label={copy.code(challenge.kind)}
        description={copy.codeHelp(challenge.kind)}
        value={entry.code}
        onChangeText={entry.change}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        style={styles.code}
      />
      {/* The code step's call to action, the same size as the email step's Send code. */}
      <Button
        variant="default"
        size="cta"
        icon={LogIn}
        label={busy === 'confirm' ? copy.signingIn : copy.confirm}
        loading={busy === 'confirm'}
        disabled={busy === 'resend' || (busy === null && entry.code.length === 0)}
        onPress={entry.submit}
      />
      <ResendButton signIn={signIn} />
      <Button
        variant="ghost"
        label={copy.useOtherEmail}
        disabled={busy !== null}
        onPress={signIn.otherEmail}
      />
    </>
  );
}

/** Resend: counts down the wait for a new code, then sends one. */
function ResendButton({ signIn }: { signIn: SignIn }) {
  const { busy, waiting, cooldown } = signIn;
  return (
    <Button
      variant="ghost"
      icon={RefreshCw}
      label={
        waiting ? copy.resendIn(cooldown.remaining) : busy === 'resend' ? copy.sending : copy.resend
      }
      loading={busy === 'resend'}
      disabled={waiting || busy === 'confirm'}
      onPress={() => void signIn.resend()}
    />
  );
}

/** What the last step said: a code sent again, or what went wrong. */
export function SignInStatus({ signIn }: { signIn: SignIn }) {
  return (
    <>
      {signIn.notice ? (
        <Alert variant="success" live>
          {signIn.notice}
        </Alert>
      ) : null}
      {signIn.error ? (
        <Alert variant="destructive" live>
          {signIn.error}
        </Alert>
      ) : null}
    </>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors.foreground },
  /** The code itself: the stat type (20/28, fixed-width digits). */
  code: { ...uiText('stat'), color: ui.colors.foreground },
}));
