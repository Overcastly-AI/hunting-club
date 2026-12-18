// The app's email-code sign-in: the expected code length comes from the challenge kind,
// and a new code can be sent after RESEND_CODE_COOLDOWN_SECONDS.
import {
  LEGAL_DOCS,
  sentenceText,
  type CodeChallenge,
  emailCodeRules,
  EMAIL_OTP_CODE_LENGTH,
  RESEND_CODE_COOLDOWN_SECONDS,
  SIGN_UP_CODE_LENGTH,
  signInCopy,
} from '@huntclub/shared';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { APP_NAME } from '@huntclub/shared/app';
import { AccessibilityInfo, StyleSheet } from 'react-native';

import { sizes, uiThemes } from '../../theme';
import { asPhoneInEachTest, PHONE_OSES } from '../../test-utils/platform';
import { hitHeight } from '../../test-utils/a11yAudit';
import { clubWrapper } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
} from '../../test-utils/fakeClubApi';
import { loadClubs } from '../store';
import { SignInScreen } from '../SignInScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

async function signInWith(challenge: CodeChallenge, api = fakeClubApi()) {
  const session = fakeSession(false);
  jest.mocked(session.requestCode).mockResolvedValue(challenge);
  const onDone = jest.fn();
  const { db, wrap } = await clubWrapper({
    session,
    api,
    secrets: memorySecureStorage(),
  });
  await render(wrap(<SignInScreen onDone={onDone} />));
  await fireEvent.changeText(screen.getByLabelText(signInCopy.email), challenge.email);
  await fireEvent.press(screen.getByRole('button', { name: signInCopy.sendCode }));
  await waitFor(() => expect(session.requestCode).toHaveBeenCalled());
  const field = await screen.findByLabelText(signInCopy.code(challenge.kind));
  return { session, onDone, field, db };
}

describe.each([
  [{ kind: 'signUp', email: 'new@example.com' } as const, SIGN_UP_CODE_LENGTH, '24 hours'],
  [
    { kind: 'signIn', email: 'dale@example.com', session: 's' } as const,
    EMAIL_OTP_CODE_LENGTH,
    '10 minutes',
  ],
])('a %s code', (challenge, length, validFor) => {
  it(`expects ${length} digits, says how long it works, and keeps a long paste whole`, async () => {
    expect(emailCodeRules(challenge.kind)).toEqual({ length, validFor });
    const { session, onDone, field } = await signInWith(challenge);
    expect(screen.getByText(signInCopy.codeHelp(challenge.kind))).toBeTruthy();

    // A paste with spaces and one digit too many: kept whole, never sent, refused on submit.
    const tooLong = '1'.repeat(length + 1);
    await fireEvent.changeText(field, ` ${tooLong.slice(0, 3)} ${tooLong.slice(3)} `);
    expect(field.props.value).toBe(tooLong);
    expect(session.confirmCode).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: signInCopy.confirm }));
    expect(screen.getByText(signInCopy.codeIncomplete(challenge.kind))).toBeTruthy();
    expect(session.confirmCode).not.toHaveBeenCalled();

    // The right number of digits goes by itself, once.
    const exact = '2'.repeat(length);
    await fireEvent.changeText(field, exact);
    await waitFor(() => expect(session.confirmCode).toHaveBeenCalledWith(challenge, exact));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(session.confirmCode).toHaveBeenCalledTimes(1);
  });

  it(`takes at most ${length} typed digits, as the shared maxLength`, async () => {
    const { session, field } = await signInWith(challenge);
    let pending!: () => void;
    jest.mocked(session.confirmCode).mockReturnValue(new Promise<void>((r) => (pending = r)));

    const full = '3'.repeat(length);
    await fireEvent.changeText(field, full.slice(0, -1));
    expect(session.confirmCode).not.toHaveBeenCalled();
    await fireEvent.changeText(field, full);
    expect(session.confirmCode).toHaveBeenCalledTimes(1);

    // One more keystroke is ignored, and pressing Sign in while it is sending sends nothing more.
    await fireEvent.changeText(field, `${full}4`);
    expect(field.props.value).toBe(full);
    await fireEvent.press(screen.getByRole('button', { name: signInCopy.signingIn }));
    expect(session.confirmCode).toHaveBeenCalledTimes(1);
    await act(async () => pending());
  });
});

const challenge = { kind: 'signIn', email: 'dale@example.com', session: 's' } as const;
const announced = () =>
  jest
    .mocked(AccessibilityInfo.announceForAccessibility)
    .mock.calls.map(([message]) => message)
    .filter((m) => m.startsWith(signInCopy.resend));
const tick = (seconds: number) => act(() => jest.advanceTimersByTime(seconds * 1000));

/** The hooks every 'Send a new code' group runs. */
function resendCodeHooks() {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockClear();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });
}

describe('Send a new code', () => {
  resendCodeHooks();

  it('waits the shared cooldown, counting down on a ghost button with a 48 px hit area', async () => {
    expect(RESEND_CODE_COOLDOWN_SECONDS).toBe(30);
    await signInWith(challenge);

    const waitingButton = screen.getByRole('button', { name: signInCopy.resendIn(30) });
    expect(waitingButton).toBeDisabled();
    expect(hitHeight(waitingButton)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    expect(StyleSheet.flatten(waitingButton.props.style).backgroundColor).toBe('transparent');

    await tick(6);
    expect(screen.getByRole('button', { name: signInCopy.resendIn(24) })).toBeDisabled();

    await tick(RESEND_CODE_COOLDOWN_SECONDS - 6);
    expect(screen.getByRole('button', { name: signInCopy.resend })).toBeEnabled();
    expect(screen.queryByText(/Send again in/)).toBeNull();
  });

  it('announces the wait when it starts and ends, not every second', async () => {
    await signInWith(challenge);
    expect(announced()).toEqual([signInCopy.resendIn(RESEND_CODE_COOLDOWN_SECONDS)]);
    await tick(RESEND_CODE_COOLDOWN_SECONDS - 1);
    expect(announced()).toHaveLength(1);
    await tick(1);
    expect(announced()).toEqual([
      signInCopy.resendIn(RESEND_CODE_COOLDOWN_SECONDS),
      signInCopy.resend,
    ]);
  });

  it('sends a new code to the same address, says so, clears the field and waits again', async () => {
    const { session, field } = await signInWith(challenge);
    await fireEvent.changeText(field, '1234');
    await tick(RESEND_CODE_COOLDOWN_SECONDS);

    await fireEvent.press(screen.getByRole('button', { name: signInCopy.resend }));
    await waitFor(() => expect(session.requestCode).toHaveBeenCalledTimes(2));
    expect(session.requestCode).toHaveBeenLastCalledWith(challenge.email);
    expect(await screen.findByText(signInCopy.resent)).toBeTruthy();
    expect(screen.getByLabelText(signInCopy.code(challenge.kind)).props.value).toBe('');
    expect(screen.getByRole('button', { name: signInCopy.resendIn(30) })).toBeDisabled();
  });
});

it("syncs right after signing in on a phone with no club: the account's club is saved", async () => {
  const challenge = { kind: 'signIn', email: 'dale@example.com', session: 's' } as const;
  const api = fakeClubApi({ onRoster: true, admin: true });
  const { session, field, db } = await signInWith(challenge, api);
  jest.mocked(session.confirmCode).mockImplementation(async () => {
    session.isSignedIn = async () => true; // signed in from here on
  });
  await fireEvent.changeText(field, '2'.repeat(EMAIL_OTP_CODE_LENGTH));
  await waitFor(async () =>
    expect((await loadClubs(db)).map((c) => [c.id, c.role])).toEqual([[CLUB_ID, 'admin']]),
  );
});

describe('the agreement under the email step (M5/M6)', () => {
  it('names the Terms and Privacy Policy, each a 48 px link', async () => {
    const { wrap } = await clubWrapper({
      session: fakeSession(false),
      api: fakeClubApi(),
      secrets: memorySecureStorage(),
    });
    await render(wrap(<SignInScreen onDone={jest.fn()} />));
    expect(screen.getByText(sentenceText(signInCopy.agreement))).toBeTruthy();
    for (const doc of Object.values(LEGAL_DOCS)) {
      const link = screen.getByRole('button', { name: doc.title });
      expect(hitHeight(link)).toBeGreaterThanOrEqual(sizes.minTapTarget);
    }
  });
});

/** Opens the sign-in screen at its email step, signed out. */
async function emailStep() {
  const session = fakeSession(false);
  jest
    .mocked(session.requestCode)
    .mockResolvedValue({ kind: 'signIn', email: 'dale@example.com', session: 's' });
  const { wrap } = await clubWrapper({
    session,
    api: fakeClubApi(),
    secrets: memorySecureStorage(),
  });
  await render(wrap(<SignInScreen onDone={jest.fn()} />));
  return {
    session,
    field: screen.getByLabelText(signInCopy.email),
    send: () => screen.getByRole('button', { name: signInCopy.sendCode }),
  };
}

// Overcastly Design audit (P0): the sign-in screen read as blank, its one button greyed out with
// no reason given. It shows its words and the field at once, says what Send code needs until the
// field holds an address (the shared isPlausibleEmail, as the web admin checks), and Send code
// and the keyboard's Send then work. The same on iOS and Android.
describe.each(PHONE_OSES)('the email step on %s', (os) => {
  asPhoneInEachTest(os);

  it('shows its title, words, field and Send code at once, and says what Send code needs', async () => {
    const { send } = await emailStep();
    expect(screen.getByRole('header', { name: signInCopy.title })).toBeTruthy();
    expect(screen.getByText(signInCopy.reassurance)).toBeTruthy();
    expect(screen.getByLabelText(signInCopy.email)).toBeTruthy();
    expect(send()).toBeDisabled();
    expect(screen.getByText(signInCopy.emailNeeded)).toBeTruthy();
    expect(hitHeight(send())).toBeGreaterThanOrEqual(sizes.minTapTarget);
  });

  it('keeps Send code waiting, with its reason, until the field holds an address', async () => {
    const { field, send } = await emailStep();
    for (const typo of ['dale', 'dale@', 'dale@example', 'dale @example.com']) {
      await fireEvent.changeText(field, typo);
      expect([typo, send().props.accessibilityState?.disabled]).toEqual([typo, true]);
      expect(screen.getByText(signInCopy.emailNeeded)).toBeTruthy();
    }
    await fireEvent.changeText(field, ' dale@example.com ');
    expect(send()).toBeEnabled();
    expect(screen.queryByText(signInCopy.emailNeeded)).toBeNull();
  });

  it('sends the code from Send code, to the address without its spaces', async () => {
    const { field, send, session } = await emailStep();
    await fireEvent.changeText(field, ' dale@example.com ');
    await fireEvent.press(send());
    await waitFor(() => expect(session.requestCode).toHaveBeenCalledWith('dale@example.com'));
    expect(await screen.findByLabelText(signInCopy.code('signIn'))).toBeTruthy();
  });

  it("sends the code from the keyboard's Send, and only once the field holds an address", async () => {
    const { field, session } = await emailStep();
    expect(field.props.returnKeyType).toBe('send');
    await fireEvent.changeText(field, 'dale@');
    await fireEvent(field, 'submitEditing');
    expect(session.requestCode).not.toHaveBeenCalled();
    await fireEvent.changeText(field, 'dale@example.com');
    await fireEvent(field, 'submitEditing');
    await waitFor(() => expect(session.requestCode).toHaveBeenCalledWith('dale@example.com'));
  });
});

// Design, 2026-12-17 (Screen 2): the mark and the app's name centred over the mark's contours
// along the top edge, who it is for with the radio needing no account (the shared copy), and
// Send code as the first-run call to action: 52 tall, full width, orange once the email is
// plausible. The same on iOS and Android.
describe.each(PHONE_OSES)('the first-run look on %s', (os) => {
  asPhoneInEachTest(os);

  it('draws the mark, the app name and the contours, with the reassurance from the shared copy', async () => {
    await emailStep();
    expect(screen.getByText(APP_NAME)).toBeTruthy();
    expect(screen.getByTestId('first-run-contours', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText(signInCopy.reassurance)).toBeTruthy();
    expect(screen.queryByText(signInCopy.intro)).toBeNull();
  });

  it('draws Send code 52 tall and full width, orange once the email is plausible', async () => {
    const { field, send } = await emailStep();
    const style = () => StyleSheet.flatten(send().props.style) as Record<string, unknown>;
    expect(style()).toMatchObject({ minHeight: sizes.control, alignSelf: 'stretch' });
    expect(sizes.control).toBe(52);
    expect(style().backgroundColor).not.toBe(uiThemes.light.colors.primary);
    await fireEvent.changeText(field, 'dale@example.com');
    expect(style().backgroundColor).toBe(uiThemes.light.colors.primary);
  });

  it("draws the code step's Sign in the same call to action as Send code: 52 tall, full width", async () => {
    // Design and UI Director, review of #556: it was the smaller lg button.
    await signInWith({ kind: 'signIn', email: 'dale@example.com', session: 's' });
    const signIn = screen.getByRole('button', { name: signInCopy.confirm });
    expect(StyleSheet.flatten(signIn.props.style)).toMatchObject({
      minHeight: sizes.control,
      alignSelf: 'stretch',
    });
  });
});
