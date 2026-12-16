// Location sharing (Milestone 17) in Club settings: Zone only waits for every member's app, saves
// at once, and recommends a club key reset; members read the policy only.
import {
  APP_FEATURE_LEVEL,
  CLUB_SETTINGS,
  LOCATION_POLICY_LABELS,
  LOCATION_POLICY_SET_BY_ADMIN,
  LOCATION_SHARING_TITLE,
  RESET_CLUB_KEY,
  ZONE_ONLY_RESET_PROMPT,
  zoneOnlyWaitsFor,
  ZONE_ONLY_WAITING_TITLE,
  ClubApiRequestError,
  ZONE_ONLY_REFUSED,
} from '@huntclub/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderSignedIn } from '../testing/app';
import { asMember, fakeClubClient, sampleData } from '../testing/fakeClubApi';
import { SETTINGS } from '../testing/clubSettings';

const zoneChoice = () =>
  screen.findByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.zone) });

describe('Location sharing (Milestone 17): waiting for members', () => {
  it("waits for Zone only until every member's app knows it, naming who from the roster", async () => {
    const data = sampleData();
    data.members = data.members.map((m, i) =>
      i === 0 ? { ...m, appLevel: APP_FEATURE_LEVEL } : m,
    );
    await renderSignedIn(data, SETTINGS);
    fireEvent.click(await zoneChoice());
    const words = await screen.findByText(zoneOnlyWaitsFor(['Ruth Keller', 'Sam Ortiz']));
    expect(data.club?.locationPolicy ?? 'exact').toBe('exact');
    // Information, not an error (UI review 2026-12-08): a neutral status with its heading,
    // never the red alert of a failure.
    const notice = words.closest('[data-slot="alert"]')!;
    expect(notice.getAttribute('role')).toBe('status');
    expect(within(notice as HTMLElement).getByText(ZONE_ONLY_WAITING_TITLE)).toBeTruthy();
    expect(notice.className).not.toMatch(/destructive/);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('calls the admin reading it "you", never by their own name (UI review 2026-12-09)', async () => {
    const data = sampleData();
    const me = data.members[0]!;
    await renderSignedIn(data, SETTINGS);
    fireEvent.click(await zoneChoice());
    const words = await screen.findByText(zoneOnlyWaitsFor(['Ruth Keller', 'Sam Ortiz'], true));
    expect(words.textContent).toMatch(/Waiting for you, Ruth Keller and Sam Ortiz:/);
    expect(words.textContent).not.toContain(me.displayName);
  });
});

describe('Location sharing (Milestone 17): setting Zone only', () => {
  it('an admin sets Zone only once every member is up to date', async () => {
    const data = sampleData();
    data.members = data.members.map((m) => ({ ...m, appLevel: APP_FEATURE_LEVEL }));
    await renderSignedIn(data, SETTINGS);
    fireEvent.click(await zoneChoice());
    await waitFor(() => expect(data.club?.locationPolicy).toBe('zone'));
    await waitFor(async () =>
      expect((await zoneChoice()).getAttribute('aria-checked')).toBe('true'),
    );
    // It saves the moment it is picked: said under the heading, and toasted (one save model).
    const section = screen.getByRole('region', { name: LOCATION_SHARING_TITLE });
    expect(within(section).getByText(CLUB_SETTINGS.savesAtOnce)).toBeTruthy();
    expect(
      await screen.findByText(CLUB_SETTINGS.locationSharing.saved(LOCATION_POLICY_LABELS.zone)),
    ).toBeTruthy();
  });

  it.each([
    ['conflict', 409, ZONE_ONLY_REFUSED],
    ['forbidden', 403, CLUB_SETTINGS.locationSharing.failed],
  ] as const)(
    "says the club service's %s refusal in its own words, never the server's",
    async (code, status, said) => {
      const data = sampleData();
      data.members = data.members.map((m) => ({ ...m, appLevel: APP_FEATURE_LEVEL }));
      const client = fakeClubClient(data);
      vi.spyOn(client, 'updateClub').mockRejectedValue(
        new ClubApiRequestError(code, status, 'raw server words'),
      );
      await renderSignedIn(data, SETTINGS, client);
      fireEvent.click(await zoneChoice());
      expect(await screen.findByText(said)).toBeTruthy();
      expect(screen.queryByText(/raw server words/)).toBeNull();
    },
  );
});

describe('Location sharing (Milestone 17): the key reset prompt', () => {
  it('recommends resetting the club key after the switch; Not now keeps the key', async () => {
    const data = sampleData();
    data.members = data.members.map((m) => ({ ...m, appLevel: APP_FEATURE_LEVEL }));
    await renderSignedIn(data, SETTINGS);
    fireEvent.click(await zoneChoice());
    const prompt = await screen.findByRole('alertdialog', { name: ZONE_ONLY_RESET_PROMPT.title });
    expect(data.club?.locationPolicy).toBe('zone');
    expect(within(prompt).getByText(ZONE_ONLY_RESET_PROMPT.body)).toBeTruthy();
    fireEvent.click(within(prompt).getByRole('button', { name: ZONE_ONLY_RESET_PROMPT.later }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(data.keyVersion ?? 1).toBe(1);
  });

  it('Reset key now from the Zone only prompt resets the club key', async () => {
    const data = sampleData();
    data.members = data.members.map((m) => ({ ...m, appLevel: APP_FEATURE_LEVEL }));
    await renderSignedIn(data, SETTINGS);
    fireEvent.click(await zoneChoice());
    const prompt = await screen.findByRole('alertdialog', { name: ZONE_ONLY_RESET_PROMPT.title });
    fireEvent.click(within(prompt).getByRole('button', { name: ZONE_ONLY_RESET_PROMPT.reset }));
    await waitFor(() => expect(data.keyVersion).toBe(2));
    expect(await screen.findByText(RESET_CLUB_KEY.done)).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
  });
});

describe('Location sharing (Milestone 17): members', () => {
  it('a member reads the policy and cannot change it', async () => {
    const data = sampleData();
    asMember(data);
    data.members[1] = { ...data.members[1]!, role: 'admin' };
    await renderSignedIn(data, SETTINGS);
    expect(await screen.findByText(new RegExp(LOCATION_POLICY_SET_BY_ADMIN))).toBeTruthy();
    expect(
      screen.queryByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.zone) }),
    ).toBeNull();
    // Nor is the club key theirs to reset, nor the Club ID theirs to hand to support.
    expect(screen.queryByRole('button', { name: RESET_CLUB_KEY.action })).toBeNull();
    expect(screen.queryByText(CLUB_SETTINGS.clubId.label)).toBeNull();
    expect(screen.queryByRole('button', { name: CLUB_SETTINGS.clubId.copy })).toBeNull();
  });
});
