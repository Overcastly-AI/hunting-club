import {
  CognitoAuthError,
  emailCodeRules,
  isPlausibleEmail,
  RESEND_CODE_COOLDOWN_SECONDS,
  type CodeChallenge,
} from '@huntclub/shared';
import { useState } from 'react';
import { LogIn, Mail, RefreshCw } from 'lucide-react-native';
import { Text } from 'react-native';

import { LegalAgreement } from '../about/LegalAgreement';
import { useAnnounce } from '../components/announce';
import { Screen } from '../components/Screen';
import { useCodeEntry } from '@huntclub/shared/useCodeEntry';
import { useCooldown } from '@huntclub/shared/useCooldown';
import { makeUiStyles, uiText } from '../theme';
import { useClub } from './ClubProvider';
import { clubCopy } from './copy';
import { Alert, Button, TextField } from '../ui';

const copy = clubCopy.signIn;

type Busy = 'send' | 'resend' | 'confirm' | null;

/**
 * Email → the code from the email → signed in. Then the account's clubs sync (those on the
 * phone and those it hasn't got yet, such as a club its admin set up on the web). The
 * code's length depends on the challenge (emailCodeRules): a new account's code and a
 * sign-in code differ.
 */
export function SignInScreen({ onDone }: { onDone: () => void }) {
  const styles = useStyles();
  const { session, reload, sync } = useClub();
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState<CodeChallenge | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const cooldown = useCooldown(RESEND_CODE_COOLDOWN_SECONDS);
  const waiting = challenge !== null && cooldown.remaining > 0;
  // The shared check the web admin makes before asking for a code (Cognito decides for real):
  // Send code is ready once the field holds an address, and the field says what it needs until then.
  const emailReady = isPlausibleEmail(email);

  // Said once when the wait starts and once when a new code can be sent, never every second:
  // the button's own text counts down but is not a live region. A wait always starts at the
  // full cooldown (every code sent restarts it), so this text changes only at those two points.
  const waitNotice =
    challenge === null
      ? undefined
      : waiting
        ? copy.resendIn(RESEND_CODE_COOLDOWN_SECONDS)
        : copy.resend;
  useAnnounce(waitNotice, { withoutLiveRegion: true });

  const attempt = async (kind: Exclude<Busy, null>, step: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    setNotice(null);
    try {
      await step();
    } catch (e) {
      setError(copy.errors[e instanceof CognitoAuthError ? e.code : 'unknown']);
    } finally {
      setBusy(null);
    }
  };

  const sendCode = () =>
    attempt('send', async () => {
      setChallenge(await session.requestCode(email.trim()));
      cooldown.start();
    });
  const resend = () =>
    attempt('resend', async () => {
      setChallenge(await session.requestCode(challenge!.email));
      entry.clear();
      setNotice(copy.resent);
      cooldown.start();
    });
  // The web admin's code step: maxLength from the shared code-length rule, sent as soon as the
  // last digit lands, one confirm at a time. A paste that is too long is kept whole and refused
  // (codeIncomplete), never cut down. The rule is applied in JS, not by TextInput's own
  // maxLength, because iOS and Android both cut a long paste to fit before onChangeText sees it.
  const entry = useCodeEntry({
    maxLength: challenge ? emailCodeRules(challenge.kind).length : undefined,
    confirm: (code) =>
      attempt('confirm', async () => {
        await session.confirmCode(challenge!, code);
        await reload();
        onDone();
        await sync().catch(() => undefined);
      }),
    incomplete: () => {
      setNotice(null);
      setError(copy.codeIncomplete(challenge!.kind));
    },
  });

  return (
    <Screen title={copy.title} description={copy.intro}>
      {challenge === null ? (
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
          <Button
            variant="default"
            size="lg"
            icon={Mail}
            label={busy === 'send' ? copy.sending : copy.sendCode}
            loading={busy === 'send'}
            disabled={busy === null && !emailReady}
            onPress={() => void sendCode()}
          />
          <LegalAgreement sentence={copy.agreement} />
        </>
      ) : (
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
          <Button
            variant="default"
            size="lg"
            icon={LogIn}
            label={busy === 'confirm' ? copy.signingIn : copy.confirm}
            loading={busy === 'confirm'}
            disabled={busy === 'resend' || (busy === null && entry.code.length === 0)}
            onPress={entry.submit}
          />
          <Button
            variant="ghost"
            icon={RefreshCw}
            label={
              waiting
                ? copy.resendIn(cooldown.remaining)
                : busy === 'resend'
                  ? copy.sending
                  : copy.resend
            }
            loading={busy === 'resend'}
            disabled={waiting || busy === 'confirm'}
            onPress={() => void resend()}
          />
          <Button
            variant="ghost"
            label={copy.useOtherEmail}
            disabled={busy !== null}
            onPress={() => {
              setChallenge(null);
              entry.clear();
            }}
          />
        </>
      )}
      {notice ? (
        <Alert variant="success" live>
          {notice}
        </Alert>
      ) : null}
      {error ? (
        <Alert variant="destructive" live>
          {error}
        </Alert>
      ) : null}
    </Screen>
  );
}

const useStyles = makeUiStyles((ui) => ({
  body: { ...uiText('body'), color: ui.colors.foreground },
  /** The code itself: the stat type (20/28, fixed-width digits). */
  code: { ...uiText('stat'), color: ui.colors.foreground },
}));
