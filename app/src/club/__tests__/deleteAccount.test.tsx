// Delete account on the Club tab (App Store 5.1.1(v)): the row for a signed-in hunter only, the
// typed confirm, the only-admin refusal, no signal, and after it the phone signed out with the
// account's club keys gone. In-memory database and the fake club API.
import { ACCOUNT_DELETION, DELETE_ACCOUNT_WORD, soleAdminLine } from '@huntclub/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { clubWrapper } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  rosterMember,
  USER_ID,
} from '../../test-utils/fakeClubApi';
import { ClubSection } from '../ClubSection';
import { clubCopy } from '../copy';
import { loadQueuedName, queueNameSync } from '../nameSync';
import { loadAdminClubKeys, loadClubs } from '../store';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const NOW = Date.parse('2026-11-26T12:00:00Z');
const PAID = '2027-02-01T00:00:00.000Z';
const ROW = `${ACCOUNT_DELETION.action}. ${ACCOUNT_DELETION.hint}`;

/** Signed in (or not) on the Club tab; a sign-out signs this session out. */
async function open(api: ReturnType<typeof fakeClubApi>, signedIn = true) {
  let on = signedIn;
  const base = fakeSession(signedIn);
  const signOut = jest.fn(async () => {
    on = false;
  });
  const session = {
    ...base,
    isSignedIn: async () => on,
    user: async () => (on ? base.user() : undefined),
    signOut,
  } as unknown as typeof base;
  const secrets = memorySecureStorage();
  const view = await clubWrapper({ session, api, secrets }, () => NOW);
  await render(view.wrap(<ClubSection now={() => NOW} />));
  return { ...view, secrets, signOut };
}

/** Opens the sheet from the row and types the word (or `typed`). */
async function confirm(typed: string = DELETE_ACCOUNT_WORD) {
  await fireEvent.press(await screen.findByRole('button', { name: ROW }));
  await fireEvent.changeText(screen.getByLabelText(ACCOUNT_DELETION.typeLabel), typed);
  return screen.getByRole('button', { name: ACCOUNT_DELETION.action });
}

it('is never offered to a hunter with no account (free: no club service at all)', async () => {
  const api = fakeClubApi();
  await open(api, false);
  expect(await screen.findByText(clubCopy.section.signIn)).toBeTruthy();
  expect(screen.queryByText(ACCOUNT_DELETION.action)).toBeNull();
  expect(api.deleteMyAccount).not.toHaveBeenCalled();
});

it('is the last Club account row, says it needs signal, and lists what it removes', async () => {
  await open(fakeClubApi({ onRoster: true, featuresUntil: PAID }));
  await screen.findByRole('header', { name: 'Oak Ridge' });
  const labels = screen.getAllByRole('button').map((node) => node.props.accessibilityLabel);
  expect(labels.at(-1)).toBe(ROW);
  await fireEvent.press(screen.getByRole('button', { name: ROW }));
  expect(await screen.findByText(ACCOUNT_DELETION.title)).toBeTruthy();
  for (const effect of ACCOUNT_DELETION.effects)
    expect(screen.getByText(`• ${effect}`)).toBeTruthy();
});

it('waits for the word; Keep my account changes nothing', async () => {
  const api = fakeClubApi({ onRoster: true, featuresUntil: PAID });
  await open(api);
  await screen.findByRole('header', { name: 'Oak Ridge' });
  const button = await confirm('delete m');
  expect(button).toBeDisabled();
  await fireEvent.press(screen.getByRole('button', { name: ACCOUNT_DELETION.cancel }));
  expect(api.deleteMyAccount).not.toHaveBeenCalled();
});

it("deletes a member's account, ends the club on this phone and signs out", async () => {
  const api = fakeClubApi({ onRoster: true, featuresUntil: PAID });
  const { db, signOut } = await open(api);
  await screen.findByText(clubCopy.section.role.member);
  // A rename still waiting: it goes with the account, never to whoever signs in next.
  await queueNameSync(db, { displayName: 'Jake Smith', initials: 'JS' }, USER_ID, NOW);
  await fireEvent.press(await confirm());
  await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  expect(api.deleteMyAccount).toHaveBeenCalledTimes(1);
  // Signed out: Sign in again, and the club kept for its radio only (no role).
  expect(await screen.findByText(clubCopy.section.signIn)).toBeTruthy();
  expect(screen.queryByText(ACCOUNT_DELETION.title)).toBeNull();
  expect(screen.queryByText(clubCopy.section.role.member)).toBeNull();
  expect((await loadClubs(db)).map((club) => club.role)).toEqual([null]);
  expect(await loadQueuedName(db)).toBeNull();
});

it('forgets the radio key an admin had from the account once deleted', async () => {
  // A co-admin: the club keeps its other admin, so the account can go.
  const others = [rosterMember(2, 'Dale', 'DM', 'admin')];
  const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID, others });
  const { secrets, signOut } = await open(api);
  await screen.findByText(clubCopy.section.role.admin);
  await waitFor(async () => expect(await loadAdminClubKeys(secrets)).toHaveProperty(CLUB_ID));
  await fireEvent.press(await confirm());
  await waitFor(() => expect(signOut).toHaveBeenCalled());
  expect(await loadAdminClubKeys(secrets)).toEqual({});
});

it("refuses the club's only admin: which club, where to sort it out, nothing deleted", async () => {
  const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const { signOut } = await open(api);
  await screen.findByText(clubCopy.section.role.admin);
  await fireEvent.press(await confirm());
  expect(await screen.findByText(ACCOUNT_DELETION.refusedTitle)).toBeTruthy();
  const club = { id: CLUB_ID, name: 'Oak Ridge', livePlan: true };
  expect(screen.getByText(`• ${soleAdminLine(club, clubCopy.section.places)}`)).toBeTruthy();
  expect(screen.getByText(ACCOUNT_DELETION.byEmail)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: clubCopy.section.openBilling }));
  expect(openURL).toHaveBeenCalledWith(expect.stringContaining('billing'));
  expect(signOut).not.toHaveBeenCalled();
  openURL.mockRestore();
});

it('with no signal says so and stays open to try again', async () => {
  const options = { onRoster: true, featuresUntil: PAID, offline: false };
  const api = fakeClubApi(options);
  const { signOut } = await open(api);
  await screen.findByText(clubCopy.section.role.member);
  options.offline = true;
  await fireEvent.press(await confirm());
  expect(await screen.findByText(ACCOUNT_DELETION.needsSignal)).toBeTruthy();
  expect(screen.getByRole('button', { name: ACCOUNT_DELETION.action })).toBeTruthy();
  expect(signOut).not.toHaveBeenCalled();
});
