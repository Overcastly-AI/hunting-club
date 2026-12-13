// A01: a new admin starts on the public site, goes on to the admin's sign-in and signs up with the
// emailed code. The code comes from the shared Cognito stand-in (@huntclub/shared/memoryClub), the
// one the demo signs in with: the wrong code is refused with the sign-in's own words, then the
// right one signs the new account in, which has no club yet (A02 starts there). On the way, Use
// another email goes back to the email step without checking the code field.
import { signInCopy } from '@huntclub/shared';
import { testCode } from '@huntclub/shared/memoryClub';
import { SIGN_IN } from '../../site/src/routes';
import { expect, jobTest, test } from '../fixtures';

test.use({ entry: 'site', scenario: 'signUp' });

const EMAIL = 'new.admin@example.com';
const CODE = testCode('signUp');
/** Any other code of the same length is wrong: the right one, reversed. */
const WRONG_CODE = [...CODE].reverse().join('');

jobTest('A01', async (journey, page) => {
  await journey.click(page.getByRole('link', { name: 'Set up your club' }));
  // The header's Sign in on a desktop; on a phone the header has only the menu, so the footer's.
  await journey.click(page.getByRole('link', { name: SIGN_IN.label, exact: true }).first());
  const email = page.getByRole('textbox', { name: signInCopy.email });
  await journey.started(email);
  await email.fill(EMAIL);
  await journey.click(page.getByRole('button', { name: signInCopy.sendCode }));

  await expect(page.getByRole('heading', { level: 1, name: signInCopy.checkEmail })).toBeVisible();
  await expect(page.getByText(signInCopy.codeSent(EMAIL))).toBeVisible();
  // A detour, outside the job's clicks: Use another email only goes back. It submits nothing, so
  // the email step shows no code error; then the code is asked for again.
  await page.getByRole('button', { name: signInCopy.useOtherEmail }).click();
  await expect(page.getByRole('heading', { level: 1, name: signInCopy.title })).toBeVisible();
  await expect(email).toHaveValue(EMAIL);
  await expect(email).not.toHaveAttribute('aria-invalid');
  await expect(page.getByText(signInCopy.codeIncomplete('signUp'))).toHaveCount(0);
  await page.getByRole('button', { name: signInCopy.sendCode }).click();
  // The code is sent as soon as its last digit lands.
  const code = page.getByRole('textbox', { name: signInCopy.code('signUp') });
  await code.fill(WRONG_CODE);
  await expect(page.getByRole('alert')).toHaveText(signInCopy.errors.wrong_code);
  await code.fill(CODE);

  // Signed in as the new account, which has no club yet: My club is the Create club form.
  await expect(page.getByRole('textbox', { name: 'Club name' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create club' })).toBeVisible();
});
