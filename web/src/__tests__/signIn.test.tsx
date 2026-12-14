// The sign-in page (QUALITY_BAR section 8): signing in with an emailed code, the email and code
// fields and their checks, a new code, the page's own words and links, what a failed request
// says, one message at a time, and going back to another email.
import {
  APP_NAME,
  BETA_SIGNUP_PATH,
  ClubSession,
  CognitoAuthError,
  emailCodeRules,
  JOIN_BETA_LABEL,
  LEGAL_DOCS,
  LEGAL_PATHS,
  memoryTokenStore,
  RESEND_CODE_COOLDOWN_SECONDS,
  sentenceText,
  signInCopy,
} from '@huntclub/shared';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { adminApi } from '../api/admin';
import { App } from '../App';
import { slot } from '../map/slots';
import { SAMPLE_CAPTION } from '../pages/SignInMap';
import { ADMIN_NAV_LABEL } from '../shell/shellNav';
import { openAt, renderApp } from '../testing/app';
import {
  fakeClubClient,
  fakeCognitoAuth,
  sampleData,
  SIGNED_IN,
  testCode,
} from '../testing/fakeClubApi';
import { expectFieldError } from '../testing/forms';
import { accountButton, requestCode, signIn } from '../testing/shell';

/** The admin signed out, over a fake Cognito a test can make refuse. */
function renderSignedOut() {
  openAt('');
  const auth = fakeCognitoAuth();
  render(<App session={new ClubSession(auth, memoryTokenStore())} api={undefined} />);
  return auth;
}

const heading = (name: string) => screen.findByRole('heading', { level: 1, name });

describe('sign in, step by step', () => {
  it('says why a request for a code was refused, and stays on the email step', async () => {
    const auth = renderSignedOut();
    vi.spyOn(auth, 'requestCode').mockRejectedValueOnce(new CognitoAuthError('too_many_attempts'));
    fireEvent.change(await screen.findByLabelText(signInCopy.email), {
      target: { value: 'dale@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: signInCopy.sendCode }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      signInCopy.errors.too_many_attempts,
    );
    await heading(signInCopy.title);
    // The next attempt clears it: one message at a time.
    fireEvent.click(screen.getByRole('button', { name: signInCopy.sendCode }));
    await screen.findByLabelText(signInCopy.code('signIn'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says something went wrong for a failure that is not a sign-in refusal', async () => {
    const auth = renderSignedOut();
    vi.spyOn(auth, 'requestCode').mockRejectedValueOnce(new Error('boom'));
    fireEvent.change(await screen.findByLabelText(signInCopy.email), {
      target: { value: 'dale@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: signInCopy.sendCode }));
    expect((await screen.findByRole('alert')).textContent).toBe(signInCopy.errors.unknown);
  });

  it('keeps the one field from the email step to the code step, so it keeps focus', async () => {
    renderSignedOut();
    const email = await screen.findByLabelText(signInCopy.email);
    email.focus();
    const code = await requestCode();
    expect(code).toBe(email);
    expect(document.activeElement).toBe(code);
  });
});

describe('sign in, Use another email', () => {
  it('goes back to the email step for another email, keeping the one typed', async () => {
    const auth = renderSignedOut();
    const asked = vi.spyOn(auth, 'requestCode');
    await requestCode();
    await heading(signInCopy.checkEmail);
    fireEvent.click(screen.getByRole('button', { name: signInCopy.useOtherEmail }));
    await heading(signInCopy.title);
    const email = screen.getByLabelText<HTMLInputElement>(signInCopy.email);
    expect(email.value).toBe('dale@example.com');
    expect(screen.getByRole('button', { name: signInCopy.sendCode })).toBeTruthy();
    // Going back only goes back: it submits nothing, so no code check and no new code.
    expect(email.getAttribute('aria-invalid')).toBeNull();
    expect(screen.queryByText(signInCopy.codeIncomplete('signIn'))).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(asked).toHaveBeenCalledTimes(1);
  });
});

describe('signing in', () => {
  it('signs in with an email and the emailed code', async () => {
    renderApp();
    await screen.findByLabelText(signInCopy.email);
    await vi.waitFor(() => expect(document.title).toBe(`Sign in · ${APP_NAME}`));
    await signIn();
    // The title is set in an effect after the signed-in render commits.
    await vi.waitFor(() => expect(document.title).toBe(`My club · Club admin · ${APP_NAME}`));
    // The account button names the signed-in admin by their club name.
    const me = sampleData().members.find((m) => m.userId === SIGNED_IN.userId)!;
    const button = await accountButton();
    await vi.waitFor(() => expect(button.textContent).toContain(me.displayName));
  });

  it("puts a sample club's map beside the form, captioned as a sample", async () => {
    renderApp();
    await screen.findByLabelText(signInCopy.email);
    const map = screen.getByRole('img', { name: new RegExp(`^${SAMPLE_CAPTION}`) });
    // Pinned by MapLibre once it is up.
    await vi.waitFor(() => expect(map.querySelectorAll(slot('stand'))).toHaveLength(3));
    expect(screen.getByText(SAMPLE_CAPTION)).toBeTruthy();
    await signIn();
    // Signed-in pages draw only the club's own map.
    expect(screen.queryByText(SAMPLE_CAPTION)).toBeNull();
  });

  it('explains a wrong code and stays on the code step', async () => {
    renderApp();
    window.location.hash = '#/roster';
    // The code goes as soon as its last digit lands.
    fireEvent.change(await requestCode(), { target: { value: '99999999' } });
    expect((await screen.findByRole('alert')).textContent).toBe(signInCopy.errors.wrong_code);
    expect(screen.getByLabelText(signInCopy.code('signIn'))).toBeTruthy();
    // The route asked for stays put on the sign-in screen, then opens once signed in.
    expect(window.location.hash).toBe('#/roster');
    fireEvent.change(screen.getByLabelText(signInCopy.code('signIn')), {
      target: { value: testCode() },
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'Members' })).toBeTruthy();
  });
});

describe('the code field', () => {
  it.each(['signUp', 'signIn'] as const)(
    'expects the %s code length from the challenge, and never cuts a long paste',
    async (kind) => {
      const { length, validFor } = emailCodeRules(kind);
      renderApp(sampleData(), {
        session: new ClubSession(fakeCognitoAuth(kind), memoryTokenStore()),
        api: adminApi(fakeClubClient(sampleData())),
      });
      const input = (await requestCode(kind)) as HTMLInputElement;
      // The label, the field's limit and the check all come from the one length rule.
      expect(screen.getByLabelText(`${length}-digit code`)).toBe(input);
      expect(input.maxLength).toBe(length);
      expect(screen.getByText(signInCopy.codeHelp(kind)).textContent).toContain(validFor);
      // A paste is read whole: one digit too many is refused on submit, never cut short.
      const tooLong = testCode(kind) + '9';
      fireEvent.paste(input, {
        clipboardData: { getData: () => tooLong.split('').join(' ') },
      });
      expect(input.value).toBe(tooLong);
      fireEvent.click(screen.getByRole('button', { name: signInCopy.confirm }));
      expectFieldError(input, signInCopy.codeIncomplete(kind));
      expect(signInCopy.codeIncomplete(kind)).toContain(String(length));
      fireEvent.change(input, { target: { value: testCode(kind) } });
      await screen.findByRole('navigation', { name: ADMIN_NAV_LABEL });
    },
  );

  it('shows one message at a time', async () => {
    renderApp();
    const input = await requestCode();
    fireEvent.change(input, { target: { value: '99999999' } });
    await screen.findByRole('alert');
    fireEvent.change(input, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: signInCopy.confirm }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText(signInCopy.codeIncomplete('signIn'))).toBeTruthy();
  });
});

describe('the code field: digits, and a new code', () => {
  it('keeps only digits, and asks for every digit on submit next to the field', async () => {
    renderApp();
    const input = (await requestCode()) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '12a4' } });
    expect(input.value).toBe('124');
    const submit = screen.getByRole<HTMLButtonElement>('button', { name: signInCopy.confirm });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    expectFieldError(input, signInCopy.codeIncomplete('signIn'));
    expect(input.getAttribute('aria-describedby')).toContain(
      screen.getByText(signInCopy.codeHelp('signIn')).id,
    );
  });

  it('sends a new code on request after the cooldown, with the expiry and a spam hint', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderApp();
    await requestCode();
    expect(screen.getByText(signInCopy.codeHelp('signIn')).textContent).toMatch(/10 minutes.*spam/);
    const wait = screen.getByRole<HTMLButtonElement>('button', {
      name: signInCopy.resendIn(RESEND_CODE_COOLDOWN_SECONDS),
    });
    expect(wait.disabled).toBe(true);
    // One tick a second, as the countdown runs.
    for (let i = 0; i <= RESEND_CODE_COOLDOWN_SECONDS; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1000);
      });
    }
    vi.useRealTimers();
    fireEvent.click(screen.getByRole('button', { name: signInCopy.resend }));
    expect((await screen.findByRole('status')).textContent).toBe(signInCopy.resent);
    // A resend submits nothing: the empty code field is not checked.
    expect(
      screen.getByLabelText(signInCopy.code('signIn')).getAttribute('aria-invalid'),
    ).toBeNull();
    expect(screen.queryByText(signInCopy.codeIncomplete('signIn'))).toBeNull();
  });
});

describe('the email field', () => {
  it('checks the email on submit and explains a typo inline, without asking for a code', async () => {
    const auth = fakeCognitoAuth();
    const start = vi.spyOn(auth, 'requestCode');
    renderApp(sampleData(), { session: new ClubSession(auth, memoryTokenStore()), api: undefined });
    const email = await screen.findByLabelText<HTMLInputElement>(signInCopy.email);
    expect(email.getAttribute('inputmode')).toBe('email');
    expect(email.getAttribute('autocapitalize')).toBe('none');
    expect(email.getAttribute('spellcheck')).toBe('false');
    expect(email.placeholder).toBe(signInCopy.emailPlaceholder);
    fireEvent.change(email, { target: { value: 'dale@example' } });
    fireEvent.click(screen.getByRole('button', { name: signInCopy.sendCode }));
    expectFieldError(email, signInCopy.errors.invalid_email);
    expect(start).not.toHaveBeenCalled();
  });

  it('says Sending code while the code is on its way', async () => {
    renderApp();
    fireEvent.change(await screen.findByLabelText(signInCopy.email), {
      target: { value: 'dale@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: signInCopy.sendCode }));
    expect(screen.getByRole('button', { name: signInCopy.sending })).toBeTruthy();
    await screen.findByLabelText(signInCopy.code('signIn'));
  });
});

describe('the sign-in page', () => {
  it('shows the app name, logo, who it is for, the free app and Privacy and Terms links', async () => {
    renderApp();
    await screen.findByLabelText(signInCopy.email);
    expect(screen.getByText(APP_NAME)).toBeTruthy();
    expect(screen.getByText(signInCopy.intro)).toBeTruthy();
    // The bare mark beside the wordmark, its lines in the page's text color.
    expect(
      document.querySelector('[data-slot="brand"] [data-logo="mark"] svg')?.getAttribute('viewBox'),
    ).toBeTruthy();
    // A hunter with no club gets the free app, which needs no account.
    expect(screen.getByText(signInCopy.freeApp)).toBeTruthy();
    expect(screen.getByRole('link', { name: JOIN_BETA_LABEL }).getAttribute('href')).toBe(
      BETA_SIGNUP_PATH,
    );
    // M5/M6: the shared agreement, each document a link with a 48 px touch target (`hit`).
    const agreement = screen.getByText(
      (_, el) => el?.tagName === 'P' && el.textContent === sentenceText(signInCopy.agreement),
    );
    for (const [id, doc] of Object.entries(LEGAL_DOCS)) {
      const link = within(agreement).getByRole('link', { name: doc.title });
      expect(link.getAttribute('href')).toBe(LEGAL_PATHS[id as keyof typeof LEGAL_PATHS]);
      expect(link.className).toMatch(/\bhit\b/);
    }
  });

  it('says the club service is not ready when the cloud ids are not set yet', () => {
    renderApp(sampleData(), { session: undefined, api: undefined });
    expect(screen.getByText(/not available yet/)).toBeTruthy();
  });
});
