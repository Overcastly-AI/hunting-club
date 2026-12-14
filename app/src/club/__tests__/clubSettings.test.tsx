// Club settings on the Club tab: Location sharing, Reset club key and Edit club.
import {
  CLUB_DETAILS_PROBLEMS,
  CLUB_SETTINGS,
  ClubApiRequestError,
  LOCATION_POLICY_LABELS,
  LOCATION_POLICY_SET_BY_ADMIN,
  RESET_CLUB_KEY,
  SHOW_EXACT_LOCATION,
  ZONE_ONLY_RESET_PROMPT,
  zoneOnlyWaitsFor,
} from '@huntclub/shared';
import { seededRandom } from '@huntclub/mesh/testing';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
} from '../../test-utils/fakeClubApi';
import { NOW, openClubSection, PAID, clubScreen } from '../../test-utils/clubScreens';
import { router } from 'expo-router';

import { ClubDetailsScreen } from '../ClubDetailsScreen';
import { loadOutbox } from '../outbox';
import { CLUB_DETAILS_ROUTE } from '../routes';
import { loadAdminClubKeys, loadClubs } from '../store';
import { syncClub } from '../sync';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

describe('Location sharing (Milestone 17)', () => {
  it('a member reads the policy their admin set, and cannot change it', async () => {
    await openClubSection(fakeClubApi({ onRoster: true, featuresUntil: PAID }));
    expect(screen.getByText(LOCATION_POLICY_LABELS.exact)).toBeTruthy();
    expect(screen.getByText(new RegExp(LOCATION_POLICY_SET_BY_ADMIN))).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    // Under Exact, nobody can choose zone only: no switch.
    expect(screen.queryByText(SHOW_EXACT_LOCATION)).toBeNull();
  });

  it('an admin picks Zone only; then everyone has their own Show my exact location', async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
    const { db } = await openClubSection(api);
    await fireEvent.press(
      screen.getByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.zone) }),
    );
    await waitFor(() =>
      expect(api.updateClub).toHaveBeenCalledWith(CLUB_ID, { locationPolicy: 'zone' }),
    );
    // Reset club key is recommended; Not now keeps the key.
    expect(await screen.findByText(ZONE_ONLY_RESET_PROMPT.title)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: ZONE_ONLY_RESET_PROMPT.later }));
    expect(api.resetClubKey).not.toHaveBeenCalled();
    const toggle = await screen.findByRole('switch', { name: SHOW_EXACT_LOCATION });
    await fireEvent.press(toggle);
    await waitFor(async () => expect((await loadClubs(db))[0]?.showExact).toBe(true));
  });

  it('Reset key now after the switch to Zone only resets the key, and the radio follows it', async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
    const secrets = memorySecureStorage();
    await openClubSection(api, { secrets });
    const before = (await loadAdminClubKeys(secrets))[CLUB_ID];
    await fireEvent.press(
      screen.getByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.zone) }),
    );
    await fireEvent.press(
      await screen.findByRole('button', { name: ZONE_ONLY_RESET_PROMPT.reset }),
    );
    expect(await screen.findByText(RESET_CLUB_KEY.done)).toBeTruthy();
    const [, request] = api.resetClubKey.mock.calls[0]!;
    expect(request.channelKey).not.toBe(before);
    // The admin's own phone keeps the new key, so its radio moves to it.
    await waitFor(async () =>
      expect((await loadAdminClubKeys(secrets))[CLUB_ID]).toBe(request.channelKey),
    );
  });
});

describe('Location sharing (Milestone 17)', () => {
  it("says why the club won't take Zone only yet (members' apps), in the club's words", async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID, zoneOnlyWaits: 2 });
    await openClubSection(api);
    await fireEvent.press(
      screen.getByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.zone) }),
    );
    expect(await screen.findByText(zoneOnlyWaitsFor(2))).toBeTruthy();
    expect(
      screen.getByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.exact) }),
    ).toHaveProp('accessibilityState', expect.objectContaining({ checked: true }));
    expect(screen.queryByText(ZONE_ONLY_RESET_PROMPT.title)).toBeNull();
  });
});

describe('Reset club key (admins)', () => {
  const open = (api: ReturnType<typeof fakeClubApi>) => openClubSection(api, { seed: 12 });
  const resetRow = () =>
    screen.findByRole('button', { name: `${RESET_CLUB_KEY.action}. ${RESET_CLUB_KEY.hint}` });

  it('is not offered to a member', async () => {
    await open(fakeClubApi({ onRoster: true, featuresUntil: PAID }));
    expect(screen.queryByText(RESET_CLUB_KEY.action)).toBeNull();
  });

  it('says what a reset means first; Keep the key changes nothing', async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
    await open(api);
    await fireEvent.press(await resetRow());
    expect(await screen.findByText(RESET_CLUB_KEY.title)).toBeTruthy();
    for (const effect of RESET_CLUB_KEY.effects)
      expect(screen.getByText(`\u2022 ${effect}`)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: RESET_CLUB_KEY.cancel }));
    expect(api.resetClubKey).not.toHaveBeenCalled();
  });

  it('resets on confirm, and says so', async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
    await open(api);
    await fireEvent.press(await resetRow());
    await fireEvent.press(await screen.findByRole('button', { name: RESET_CLUB_KEY.confirm }));
    expect(await screen.findByText(RESET_CLUB_KEY.done)).toBeTruthy();
    expect(api.resetClubKey).toHaveBeenCalledTimes(1);
  });

  it('with no signal says so and stays open to try again', async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
    await open(api);
    api.resetClubKey.mockRejectedValueOnce(new ClubApiRequestError('network', 0));
    await fireEvent.press(await resetRow());
    await fireEvent.press(await screen.findByRole('button', { name: RESET_CLUB_KEY.confirm }));
    expect(await screen.findByText(RESET_CLUB_KEY.failed)).toBeTruthy();
    expect(screen.getByRole('button', { name: RESET_CLUB_KEY.confirm })).toBeTruthy();
  });
});

describe('Edit club (UI Director, 2026-12-11)', () => {
  const editRow = `${CLUB_SETTINGS.open}. ${CLUB_SETTINGS.openHint}`;
  const open = (api: ReturnType<typeof fakeClubApi>) => openClubSection(api, { seed: 13 });

  it('is the first row under the club header for an admin, and opens Club details', async () => {
    await open(fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID }));
    const [first] = screen.getAllByRole('button');
    expect(first?.props.accessibilityLabel).toBe(editRow);
    await fireEvent.press(first!);
    expect(router.push).toHaveBeenCalledWith({
      pathname: CLUB_DETAILS_ROUTE,
      params: { clubId: CLUB_ID },
    });
  });

  it('is not offered to a member', async () => {
    await open(fakeClubApi({ onRoster: true, featuresUntil: PAID }));
    expect(screen.queryByRole('button', { name: editRow })).toBeNull();
    expect(screen.queryByText(CLUB_SETTINGS.open)).toBeNull();
  });
});

const words = CLUB_SETTINGS.details;

/** The Club details screen for CLUB_ID on a synced phone; `done` is called after a save. */
async function details(api: ReturnType<typeof fakeClubApi>) {
  const view = await clubScreen({
    session: fakeSession(true),
    api,
    secrets: memorySecureStorage(),
    random: seededRandom(14),
  });
  const done = jest.fn();
  await syncClub(view.db, api, CLUB_ID, NOW);
  await render(view.wrap(<ClubDetailsScreen clubId={CLUB_ID} onDone={done} />));
  const name = await screen.findByDisplayValue('Oak Ridge');
  return { ...view, done, name };
}
const save = () => fireEvent.press(screen.getByRole('button', { name: words.save }));

describe('Edit club (UI Director, 2026-12-11)', () => {
  it('shows the name, radio region, overdue alert and Location sharing', async () => {
    await details(fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID }));
    for (const label of [words.name, words.overdue])
      expect(screen.getByLabelText(label)).toBeTruthy();
    // The radio region in plain words, the code small under it (UI Director, 2026-12-11).
    expect(
      screen.getByLabelText(`${words.region}: United States and Canada (915 MHz)`),
    ).toBeTruthy();
    expect(screen.getByText(new RegExp(words.regionCode('US')))).toBeTruthy();
    expect(
      screen.getByRole('radio', { name: new RegExp(LOCATION_POLICY_LABELS.zone) }),
    ).toBeTruthy();
  });

  it('picks the radio region from the list, never typed, and saves its code', async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
    const { done } = await details(api);
    await fireEvent.press(screen.getByLabelText(new RegExp(`^${words.region}: `)));
    await fireEvent.press(screen.getByRole('radio', { name: /^Europe and the UK \(868 MHz\)/ }));
    expect(screen.getByLabelText(`${words.region}: Europe and the UK (868 MHz)`)).toBeTruthy();
    await save();
    await waitFor(() => expect(done).toHaveBeenCalled());
    await waitFor(() =>
      expect(api.updateClub).toHaveBeenCalledWith(
        CLUB_ID,
        expect.objectContaining({ region: 'EU_868' }),
      ),
    );
  });
});

describe('Edit club (UI Director, 2026-12-11)', () => {
  it('checks by the shared rules and saves nothing until they pass', async () => {
    const { db, name, done } = await details(
      fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID }),
    );
    await fireEvent.changeText(name, '  ');
    await fireEvent.changeText(screen.getByDisplayValue('30'), '9999');
    await save();
    expect(await screen.findByText(CLUB_DETAILS_PROBLEMS.name)).toBeTruthy();
    expect(screen.getByText(CLUB_DETAILS_PROBLEMS.overdueGraceMinutes)).toBeTruthy();
    expect(await loadOutbox(db, ['club'])).toEqual([]);
    expect(done).not.toHaveBeenCalled();
  });

  it('with no signal saves on the phone at once and queues the change for the next sync', async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
    const { db, name, done } = await details(api);
    api.updateClub.mockRejectedValue(new ClubApiRequestError('network', 0));
    await fireEvent.changeText(name, 'Oak Ridge North');
    await save();
    await waitFor(() => expect(done).toHaveBeenCalled());
    expect((await loadOutbox(db, ['club'])).map((row) => row.key)).toEqual([`club:${CLUB_ID}`]);
    expect((await loadClubs(db))[0]?.name).toBe('Oak Ridge North');
  });
});
