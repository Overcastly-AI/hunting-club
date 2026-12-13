// Characterization tests for the sign-in page's steps and messages (QUALITY_BAR section 8): what
// a failed request says, one message at a time, and going back to another email.
import { ClubSession, CognitoAuthError, memoryTokenStore, signInCopy } from '@huntclub/shared';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { openAt } from '../testing/app';
import { fakeCognitoAuth } from '../testing/fakeClubApi';
import { requestCode } from '../testing/shell';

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
