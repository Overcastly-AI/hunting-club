// Reset club key in Club settings: said plainly before it resets, done on confirm, and a failure
// keeps the dialog open with a plain reason.
import { RESET_CLUB_KEY } from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderSignedIn } from '../testing/app';
import { sampleData } from '../testing/fakeClubApi';
import { SETTINGS } from '../testing/clubSettings';

describe('Reset club key', () => {
  const openReset = async () => {
    fireEvent.click(await screen.findByRole('button', { name: RESET_CLUB_KEY.action }));
    return screen.findByRole('alertdialog', { name: RESET_CLUB_KEY.title });
  };

  it('says plainly what a reset means before it resets, and Keep the key changes nothing', async () => {
    const data = sampleData();
    await renderSignedIn(data, SETTINGS);
    const dialog = await openReset();
    for (const effect of RESET_CLUB_KEY.effects)
      expect(within(dialog).getByText(effect)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: RESET_CLUB_KEY.cancel }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(data.keyVersion ?? 1).toBe(1);
  });

  it('resets the key on confirm and says to show members the new code', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn(data, SETTINGS);
    const resetClubKey = vi.spyOn(client, 'resetClubKey');
    const dialog = await openReset();
    fireEvent.click(within(dialog).getByRole('button', { name: RESET_CLUB_KEY.confirm }));
    await waitFor(() => expect(data.keyVersion).toBe(2));
    expect(resetClubKey).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(RESET_CLUB_KEY.done)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });

  it('keeps the dialog open with a plain reason when the reset fails', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn(data, SETTINGS);
    vi.spyOn(client, 'resetClubKey').mockRejectedValue(new Error('offline'));
    const dialog = await openReset();
    fireEvent.click(within(dialog).getByRole('button', { name: RESET_CLUB_KEY.confirm }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe(RESET_CLUB_KEY.failed);
    expect(screen.getByRole('alertdialog', { name: RESET_CLUB_KEY.title })).toBeTruthy();
  });
});
