// Launch order B3: Share club invite, through the browser's own share sheet (Safari on iPhone,
// Chrome on Android alike), with the invite's own link, untouched.
import { decodeJoinUrl } from '@huntclub/mesh';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { APP_NAME } from '@huntclub/shared/app';
import { SHARE_INVITE } from '@huntclub/shared/shareLinks';
import { SHARE_FAILED } from '../components/ShareButton';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import { createInviteLink } from '../testing/roster';

const withShareSheet = (share: (data: ShareData) => Promise<void>) => {
  const spy = vi.fn(share);
  Object.defineProperty(navigator, 'share', { configurable: true, value: spy });
  return spy;
};
afterEach(() => {
  delete (navigator as { share?: unknown }).share;
});

describe('Invites on the web admin: sharing an invite: the share sheet', () => {
  it("opens the share sheet with the club's invite link and Overcastly's words", async () => {
    const share = withShareSheet(async () => undefined);
    await renderSignedIn(sampleData(), '#/roster');
    const dialog = await createInviteLink();
    const link = (await screen.findByTestId<HTMLInputElement>('invite-link')).value;
    fireEvent.click(await within(dialog).findByRole('button', { name: SHARE_INVITE.action }));
    const club = sampleData().club!.name;
    await waitFor(() =>
      expect(share).toHaveBeenCalledWith({
        title: SHARE_INVITE.title(club),
        text: SHARE_INVITE.text(club),
        url: link,
      }),
    );
    // The invite's own link: no tag added, the key still only in the fragment.
    expect(new URL(link).search).toBe('');
    expect(decodeJoinUrl(link).target).toMatchObject({ kind: 'club' });
    expect(SHARE_INVITE.text(club)).toContain(APP_NAME);
    expect(SHARE_INVITE.text(club)).not.toMatch(/911|emergency/i);
  });

  it('says nothing when the admin closes the sheet, and says so when it would not open', async () => {
    const abort = new DOMException('Share canceled', 'AbortError');
    const share = withShareSheet(async () => Promise.reject(abort));
    await renderSignedIn(sampleData(), '#/roster');
    const dialog = await createInviteLink();
    const button = await within(dialog).findByRole('button', { name: SHARE_INVITE.action });
    fireEvent.click(button);
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(within(dialog).queryByText(SHARE_FAILED)).toBeNull();
    share.mockImplementation(async () => Promise.reject(new TypeError('not allowed')));
    fireEvent.click(button);
    expect(await within(dialog).findByRole('button', { name: SHARE_FAILED })).toBeTruthy();
    // The link and its copy button are still there.
    expect(screen.getByTestId('invite-link')).toBeTruthy();
  });
});

describe('Invites on the web admin: sharing an invite: no share sheet', () => {
  it('is not offered where the browser has no share sheet (the copy button does the job)', async () => {
    await renderSignedIn(sampleData(), '#/roster');
    const dialog = await createInviteLink();
    await screen.findByTestId('invite-link');
    expect(within(dialog).queryByRole('button', { name: SHARE_INVITE.action })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Copy invite link' })).toBeTruthy();
  });
});
