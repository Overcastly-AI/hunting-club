import { SHARE_INVITE } from '@huntclub/shared/shareLinks';
import { expect, jobTest } from '../fixtures';

// Launch order B3: Share club invite. The admin makes the invite as in A08, then Share invite
// opens the browser's own share sheet (Safari on iPhone, Chrome on Android) with the invite's own
// link, untouched: its key stays in the fragment. Chromium on Linux has no share sheet, so the
// test stands one in and keeps what it was given.
jobTest('A24', async (journey, page) => {
  await page.evaluate(() => {
    const shared: ShareData[] = [];
    Object.assign(window, { shared });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => void shared.push(data),
    });
  });
  await journey.openPage('roster');
  await journey.click(page.getByRole('button', { name: 'Invite members' }));
  const invite = page.getByRole('dialog', { name: 'Invite members' });
  await journey.started(invite);
  await journey.click(invite.getByRole('button', { name: 'Create invite link' }));
  const link = await invite.getByRole('textbox', { name: 'Or send this link' }).inputValue();
  expect(link).toMatch(/\/join#/);
  await journey.click(invite.getByRole('button', { name: SHARE_INVITE.action }));
  const shared = await page.evaluate(() => (window as unknown as { shared: ShareData[] }).shared);
  expect(shared).toHaveLength(1);
  expect(shared[0]!.url).toBe(link);
  expect(shared[0]!.title).toMatch(/^Join .+ on Overcastly$/);
  expect(shared[0]!.text).toContain('Overcastly');
});
