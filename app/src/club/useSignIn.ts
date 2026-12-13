import {
  CognitoAuthError,
  emailCodeRules,
  isPlausibleEmail,
  RESEND_CODE_COOLDOWN_SECONDS,
  type CodeChallenge,
} from '@huntclub/shared';
import { useCodeEntry } from '@huntclub/shared/useCodeEntry';
import { useCooldown } from '@huntclub/shared/useCooldown';
import { useState } from 'react';

import { useAnnounce } from '../components/announce';
import { useClub } from './ClubProvider';
import { clubCopy } from './copy';

const copy = clubCopy.signIn;

type Busy = 'send' | 'resend' | 'confirm' | null;

/** One sign-in step at a time: what is under way, and the error or notice it left. */
function useAttempt() {
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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
  return { busy, error, setError, notice, setNotice, attempt };
}

type Attempt = ReturnType<typeof useAttempt>;

/** What SignInScreen's steps show and do. */
export type SignIn = ReturnType<typeof useSignIn>;

/** Email → the code from the email → signed in, then the account's clubs sync (SignInScreen). */
export function useSignIn(onDone: () => void) {
  const { session } = useClub();
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState<CodeChallenge | null>(null);
  const { attempt, ...status } = useAttempt();
  const cooldown = useCooldown(RESEND_CODE_COOLDOWN_SECONDS);
  const waiting = challenge !== null && cooldown.remaining > 0;
  useWaitNotice(challenge, waiting);

  const sendCode = () =>
    attempt('send', async () => {
      setChallenge(await session.requestCode(email.trim()));
      cooldown.start();
    });
  const resend = () =>
    attempt('resend', async () => {
      setChallenge(await session.requestCode(challenge!.email));
      entry.clear();
      status.setNotice(copy.resent);
      cooldown.start();
    });
  const entry = useConfirmEntry(challenge, attempt, status, onDone);
  // The shared check the web admin makes before asking for a code (Cognito decides for real):
  // Send code is ready once the field holds an address, and the field says what it needs until then.
  const emailReady = isPlausibleEmail(email);
  const otherEmail = () => {
    setChallenge(null);
    entry.clear();
  };
  return {
    ...status,
    email,
    setEmail,
    emailReady,
    challenge,
    waiting,
    cooldown,
    entry,
    sendCode,
    resend,
    otherEmail,
  };
}

/** The code's field: sent as soon as it is whole, then the account's clubs reload and sync. */
function useConfirmEntry(
  challenge: CodeChallenge | null,
  attempt: Attempt['attempt'],
  status: Pick<Attempt, 'setNotice' | 'setError'>,
  onDone: () => void,
) {
  const { session, reload, sync } = useClub();
  // The web admin's code step: maxLength from the shared code-length rule, sent as soon as the
  // last digit lands, one confirm at a time. A paste that is too long is kept whole and refused
  // (codeIncomplete), never cut down. The rule is applied in JS, not by TextInput's own
  // maxLength, because iOS and Android both cut a long paste to fit before onChangeText sees it.
  return useCodeEntry({
    maxLength: challenge ? emailCodeRules(challenge.kind).length : undefined,
    confirm: (code) =>
      attempt('confirm', async () => {
        await session.confirmCode(challenge!, code);
        await reload();
        onDone();
        await sync().catch(() => undefined);
      }),
    incomplete: () => {
      status.setNotice(null);
      status.setError(copy.codeIncomplete(challenge!.kind));
    },
  });
}

/**
 * Said once when the wait starts and once when a new code can be sent, never every second:
 * the button's own text counts down but is not a live region. A wait always starts at the
 * full cooldown (every code sent restarts it), so this text changes only at those two points.
 */
function useWaitNotice(challenge: CodeChallenge | null, waiting: boolean) {
  const waitNotice =
    challenge === null
      ? undefined
      : waiting
        ? copy.resendIn(RESEND_CODE_COOLDOWN_SECONDS)
        : copy.resend;
  useAnnounce(waitNotice, { withoutLiveRegion: true });
}
