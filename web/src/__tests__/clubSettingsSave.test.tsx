// Saving Club settings: the switcher and My club follow, what the club refuses is said inline, and
// a change another admin made meanwhile is kept.
import {
  CLUB_DETAILS_PROBLEMS,
  CLUB_SETTINGS,
  LOCATION_POLICY_LABELS,
  ADMIN_PAGES,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { CLUB_LABEL } from '../shell/ClubSwitcher';
import { afterKeptReads, go, renderSignedIn } from '../testing/app';
import { fakeClubClient, sampleData } from '../testing/fakeClubApi';
import { field, SETTINGS, type, words } from '../testing/clubSettings';

describe('Club settings: saving', () => {
  it('saves the name, region and overdue alert, and the switcher and My club show the new name', async () => {
    const data = sampleData();
    await renderSignedIn(data, SETTINGS);
    expect(field(words.name).value).toBe(data.club!.name);
    expect(field(words.overdue).value).toBe(String(data.club!.overdueGraceMinutes));
    type(words.name, 'Cedar Hollow Hunt Club');
    type(words.region, 'EU_868');
    type(words.overdue, '60');
    fireEvent.click(screen.getByRole('button', { name: words.save }));
    expect(await screen.findByText(words.saved)).toBeTruthy();
    expect(data.club).toMatchObject({
      name: 'Cedar Hollow Hunt Club',
      region: 'EU_868',
      overdueGraceMinutes: 60,
    });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: new RegExp(`^${CLUB_LABEL}: `) }).textContent,
      ).toContain('Cedar Hollow Hunt Club'),
    );
    go('#/club');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Cedar Hollow Hunt Club' }),
    ).toBeTruthy();
  });
});

describe('Club settings: a save refused or failed', () => {
  it('refuses what the club would, inline, and focuses the first field to fix', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn(data, SETTINGS);
    const updateClub = vi.spyOn(client, 'updateClub');
    type(words.name, '  ');
    type(words.overdue, '800');
    fireEvent.click(screen.getByRole('button', { name: words.save }));
    expect(await screen.findByText(CLUB_DETAILS_PROBLEMS.name)).toBeTruthy();
    expect(screen.getByText(CLUB_DETAILS_PROBLEMS.overdueGraceMinutes)).toBeTruthy();
    expect(field(words.name).getAttribute('aria-invalid')).toBe('true');
    await waitFor(() => expect(document.activeElement).toBe(field(words.name)));
    expect(updateClub).not.toHaveBeenCalled();
  });

  it('says plainly when the save fails, and keeps what was typed', async () => {
    const data = sampleData();
    const { client } = await renderSignedIn(data, SETTINGS);
    vi.spyOn(client, 'updateClub').mockRejectedValue(new Error('server'));
    type(words.name, 'Cedar Hollow');
    fireEvent.click(screen.getByRole('button', { name: words.save }));
    expect((await screen.findByRole('alert')).textContent).toBe(words.failed);
    expect(field(words.name).value).toBe('Cedar Hollow');
  });
});

/** Opens Club settings, leaves it, and lets another admin change the club while away. */
async function changedWhileAway() {
  const data = sampleData();
  const client = fakeClubClient(data, { slow: true });
  await renderSignedIn(data, SETTINGS, client);
  go('#/roster');
  await screen.findByRole('heading', { level: 1, name: ADMIN_PAGES.roster });
  data.club = {
    ...data.club!,
    region: 'EU_868',
    overdueGraceMinutes: 45,
    locationPolicy: 'zone',
  };
  afterKeptReads();
  // Back on Club settings: what was cached shows at once, then the club loads again.
  go(SETTINGS);
  await screen.findByRole('heading', { level: 1, name: CLUB_SETTINGS.title });
  return { data, client };
}

describe('Club settings: another admin changed the club meanwhile', () => {
  it('shows their values once the club loads again, and Save waits for it', async () => {
    await changedWhileAway();
    const save = () => screen.getByRole<HTMLButtonElement>('button', { name: words.save });
    expect(field(words.region).value).not.toBe('EU_868');
    expect(save().disabled).toBe(true);
    await waitFor(() => expect(field(words.region).value).toBe('EU_868'));
    expect(field(words.overdue).value).toBe('45');
    expect(save().disabled).toBe(false);
    await waitFor(async () =>
      expect(
        (
          await screen.findByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.zone) })
        ).getAttribute('aria-checked'),
      ).toBe('true'),
    );
  });

  it("keeps the admin's own edit, and saves the other fields as the club has them now", async () => {
    const { data } = await changedWhileAway();
    type(words.name, 'Cedar Hollow');
    await waitFor(() => expect(field(words.region).value).toBe('EU_868'));
    expect(field(words.name).value).toBe('Cedar Hollow');
    fireEvent.click(screen.getByRole('button', { name: words.save }));
    expect(await screen.findByText(words.saved)).toBeTruthy();
    expect(data.club).toMatchObject({
      name: 'Cedar Hollow',
      region: 'EU_868',
      overdueGraceMinutes: 45,
    });
  });
});
