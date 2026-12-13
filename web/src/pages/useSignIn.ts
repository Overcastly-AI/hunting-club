// The sign-in page's steps (the shared sign-in client): the email, then the code from that email,
// with a resend after the cooldown. One request at a time, and one message at a time.
import {
  type ClubSession,
  type CodeChallenge,
  CognitoAuthError,
  emailCodeRules,
  isPlausibleEmail,
  RESEND_CODE_COOLDOWN_SECONDS,
  signInCopy as copy,
} from '@huntclub/shared';
import { useCodeEntry } from '@huntclub/shared/useCodeEntry';
import { useCooldown } from '@huntclub/shared/useCooldown';
import { useState, type ClipboardEvent, type FormEvent } from 'react';

/** The request on its way: the button it came from says so. */
export type SignInBusy = null | 'send' | 'resend' | 'confirm';

/** The form's lines: what is wrong with the field, what went wrong, and a notice. */
function useSignInMessages(initialNotice: string | undefined) {
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(initialNotice ?? null);
  const clear = () => {
    setFieldError(null);
    setError(null);
    setNotice(null);
  };
  /** The field's problem, alone. */
  const fieldProblem = (problem: string) => {
    clear();
    setFieldError(problem);
  };
  return { fieldError, error, notice, setFieldError, setError, setNotice, clear, fieldProblem };
}
type SignInMessages = ReturnType<typeof useSignInMessages>;

/** Runs one request at a time; a new attempt clears the last message, a refusal says why. */
function useSignInRequest(messages: SignInMessages) {
  const [busy, setBusy] = useState<SignInBusy>(null);
  async function run(kind: Exclude<SignInBusy, null>, step: () => Promise<void>) {
    if (busy) return;
    setBusy(kind);
    // One message at a time: a new attempt clears the last one.
    messages.clear();
    try {
      await step();
    } catch (e) {
      messages.setError(copy.errors[e instanceof CognitoAuthError ? e.code : 'unknown']);
    } finally {
      setBusy(null);
    }
  }
  return { busy, run };
}
type SignInRequest = ReturnType<typeof useSignInRequest>;

/** Asks for a code by email: the challenge it answers with, and the resend cooldown it starts. */
function useCodeRequest(session: ClubSession, run: SignInRequest['run']) {
  const [challenge, setChallenge] = useState<CodeChallenge | null>(null);
  const cooldown = useCooldown(RESEND_CODE_COOLDOWN_SECONDS);
  const request = (kind: 'send' | 'resend', address: string, then?: () => void) =>
    run(kind, async () => {
      setChallenge(await session.requestCode(address));
      cooldown.start();
      then?.();
    });
  return { challenge, setChallenge, cooldown, request };
}

export function useSignIn(
  session: ClubSession,
  onSignedIn: (email: string) => void,
  initialNotice: string | undefined,
) {
  const [email, setEmail] = useState('');
  const messages = useSignInMessages(initialNotice);
  const { busy, run } = useSignInRequest(messages);
  const { challenge, setChallenge, cooldown, request } = useCodeRequest(session, run);
  const sendCode = (e: FormEvent) => {
    e.preventDefault();
    if (!isPlausibleEmail(email)) {
      messages.fieldProblem(copy.errors.invalid_email);
      return;
    }
    messages.setFieldError(null);
    void request('send', email.trim());
  };
  const resend = () => {
    if (!challenge || cooldown.remaining > 0) return;
    void request('resend', challenge.email, () => {
      entry.clear();
      messages.setNotice(copy.resent);
    });
  };
  const entry = useChallengeCode(challenge, messages, (sent, value) =>
    run('confirm', async () => {
      await session.confirmCode(sent, value);
      onSignedIn(sent.email);
    }),
  );
  const otherEmail = () => {
    setChallenge(null);
    entry.clear();
    messages.clear();
  };
  const actions = { sendCode, resend, otherEmail };
  return { email, setEmail, challenge, messages, busy, cooldown, entry, ...actions };
}

/**
 * The code field: digits only, sent as soon as the last one lands, one confirm at a time (shared
 * with the app). A paste is read whole (spaces and dashes dropped) rather than cut at maxlength
 * first: a code with one digit too many is refused on submit, never silently shortened.
 */
function useChallengeCode(
  challenge: CodeChallenge | null,
  messages: SignInMessages,
  send: (challenge: CodeChallenge, code: string) => Promise<void>,
) {
  const entry = useCodeEntry({
    maxLength: challenge ? emailCodeRules(challenge.kind).length : undefined,
    confirm: (value) => {
      if (!challenge) return Promise.resolve();
      messages.setFieldError(null);
      return send(challenge, value);
    },
    incomplete: () => {
      if (challenge) messages.fieldProblem(copy.codeIncomplete(challenge.kind));
    },
  });
  const confirm = (e: FormEvent) => {
    e.preventDefault();
    entry.submit();
  };
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    entry.change(e.clipboardData.getData('text'));
  };
  return { ...entry, confirm, paste };
}
