// A01: a new admin starts on the public site, goes on to the admin's sign-in and signs up with the
// emailed code. The code comes from the shared Cognito stand-in (@huntclub/shared/memoryClub), the
// one the demo signs in with: the wrong code is refused with the sign-in's own words, then the
// right one signs the new account in, which has no club yet (A02 starts there). On the way, Use
// another email and Send a new code leave the code field unchecked (neither submits the form).
import { RESEND_CODE_COOLDOWN_SECONDS, SECOND_MS, signInCopy } from '@huntclub/shared';
import { testCode } from '@huntclub/shared/memoryClub';
import { SEE_CLUBS, SIGN_IN } from '../../site/src/links';
import { expect, jobTest, test } from '../fixtures';

test.use({ entry: 'site', scenario: 'signUp' });

const EMAIL = 'new.admin@example.com';
const CODE = testCode('signUp');
/** Any other code of the same length is wrong: the right one, reversed. */
const WRONG_CODE = [...CODE].reverse().join('');

jobTest('A01', async (journey, page) => {
  // A fake clock that runs on its own, so the resend cooldown can be run on (below).
  await page.clock.install();
  await journey.click(page.getByRole('link', { name: SEE_CLUBS.label }).first());
  // The header's Sign in on a desktop; on a phone the header has only the menu, so the footer's.
  await journey.click(page.getByRole('link', { name: SIGN_IN.label, exact: true }).first());
  const email = page.getByRole('textbox', { name: signInCopy.email });
  await journey.started(email);
  await email.fill(EMAIL);
  await journey.click(page.getByRole('button', { name: signInCopy.sendCode }));

  await expect(page.getByRole('heading', { level: 1, name: signInCopy.checkEmail })).toBeVisible();
  await expect(page.getByText(signInCopy.codeSent(EMAIL))).toBeVisible();
  // A detour, outside the job's clicks: Use another email and Send a new code submit nothing, so
  // neither checks the empty code field. Use another email only goes back to the email step.
  // Clicked from script (as automation and some assistive tech do): the form's default action
  // then runs before React re-renders, which is when a button without type="button" submitted.
  const incomplete = page.getByText(signInCopy.codeIncomplete('signUp'));
  await page.getByRole('button', { name: signInCopy.useOtherEmail }).dispatchEvent('click');
  await expect(page.getByRole('heading', { level: 1, name: signInCopy.title })).toBeVisible();
  await expect(email).toHaveValue(EMAIL);
  await expect(email).not.toHaveAttribute('aria-invalid');
  await expect(incomplete).toHaveCount(0);
  await page.getByRole('button', { name: signInCopy.sendCode }).click();
  const code = page.getByRole('textbox', { name: signInCopy.code('signUp') });
  await expect(code).toBeVisible();
  // Send a new code, once the cooldown has run (the page's clock run on, not waited out).
  await page.clock.runFor(RESEND_CODE_COOLDOWN_SECONDS * SECOND_MS);
  const resend = page.getByRole('button', { name: signInCopy.resend });
  await expect(resend).toBeEnabled();
  await resend.dispatchEvent('click');
  await expect(page.getByRole('status')).toHaveText(signInCopy.resent);
  await expect(code).not.toHaveAttribute('aria-invalid');
  await expect(incomplete).toHaveCount(0);
  // The code is sent as soon as its last digit lands.
  await code.fill(WRONG_CODE);
  await expect(page.getByRole('alert')).toHaveText(signInCopy.errors.wrong_code);
  await code.fill(CODE);

  // Signed in as the new account, which has no club yet: My club is the Create club form.
  await expect(page.getByRole('textbox', { name: 'Club name' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create club' })).toBeVisible();
});
