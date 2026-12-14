// Leave club and Delete club (job A21) in the club's settings, on iOS and Android alike: the
// member's way in from the Club tab, the danger zone's rows, the confirm sheets, the rules said
// before asking (the only admin) and the club service's refusals (a plan that still bills), no
// signal said in place, and the club ended on this phone once done. In-memory database and the
// fake club API.
import { CLUB_SETTINGS, clubEndRefusalWords, DELETE_CLUB, LEAVE_CLUB } from '@huntclub/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';

import { asPhoneInEachTest, PHONE_OSES } from '../../test-utils/platform';
import { clubWrapper } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  rosterMember,
} from '../../test-utils/fakeClubApi';
import { ClubDetailsScreen } from '../ClubDetailsScreen';
import { ClubSection } from '../ClubSection';
import { clubCopy } from '../copy';
import { CLUB_DETAILS_ROUTE } from '../routes';
import { loadAdminClubKeys, loadClubs } from '../store';
import { syncClub } from '../sync';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const NOW = Date.parse('2026-11-26T12:00:00Z');
const PAID = '2027-02-01T00:00:00.000Z';
const CLUB = 'Oak Ridge';
const places = clubCopy.section.places;
const LEAVE_ROW = `${LEAVE_CLUB.action}. ${LEAVE_CLUB.hint}`;
const DELETE_ROW = `${DELETE_CLUB.action}. ${DELETE_CLUB.hint}`;
/** Another admin beside this phone's account, so nothing holds it. */
const coAdmin = () => [rosterMember(2, 'Dale', 'DM', 'admin')];

/** The club's settings on a synced phone, signed in; `done` is called once the screen is done. */
async function settings(api: ReturnType<typeof fakeClubApi>) {
  const secrets = memorySecureStorage();
  const view = await clubWrapper({ session: fakeSession(true), api, secrets }, () => NOW);
  await syncClub(view.db, api, CLUB_ID, NOW);
  const done = jest.fn();
  await render(view.wrap(<ClubDetailsScreen clubId={CLUB_ID} onDone={done} />));
  await screen.findByRole('button', { name: LEAVE_ROW });
  return { ...view, secrets, done };
}

/** The club on this phone has ended: kept for its radio only (no role). */
const endedOnPhone = async (db: Awaited<ReturnType<typeof settings>>['db']) =>
  expect((await loadClubs(db)).map((club) => club.role)).toEqual([null]);

/** As this phone, with no navigation yet in each test. */
function onPhoneHooks(os: (typeof PHONE_OSES)[number]) {
  asPhoneInEachTest(os);
  beforeEach(() => jest.mocked(router.push).mockClear());
}

describe.each(PHONE_OSES)('on %s', (os) => {
  onPhoneHooks(os);

  it("gives a member Club settings on the Club tab, opening the club's settings", async () => {
    const api = fakeClubApi({ onRoster: true, featuresUntil: PAID });
    const view = await clubWrapper(
      { session: fakeSession(true), api, secrets: memorySecureStorage() },
      () => NOW,
    );
    await render(view.wrap(<ClubSection now={() => NOW} />));
    const row = await screen.findByRole('button', {
      name: `${CLUB_SETTINGS.title}. ${clubCopy.section.settingsHint}`,
    });
    await fireEvent.press(row);
    expect(router.push).toHaveBeenCalledWith({
      pathname: CLUB_DETAILS_ROUTE,
      params: { clubId: CLUB_ID },
    });
  });

  it("gives a member Leave club alone; an admin's danger zone adds Delete club", async () => {
    await settings(fakeClubApi({ onRoster: true, featuresUntil: PAID }));
    expect(screen.getByText(CLUB_SETTINGS.dangerZone)).toBeTruthy();
    expect(screen.queryByRole('button', { name: DELETE_ROW })).toBeNull();
    await settings(fakeClubApi({ onRoster: true, admin: true, others: coAdmin() }));
    expect(screen.getByRole('button', { name: DELETE_ROW })).toBeTruthy();
  });

  it('a member leaves: what happens, then off the roster and the club ended here', async () => {
    const api = fakeClubApi({ onRoster: true, featuresUntil: PAID, others: coAdmin() });
    const { db, done } = await settings(api);
    await fireEvent.press(screen.getByRole('button', { name: LEAVE_ROW }));
    expect(await screen.findByText(LEAVE_CLUB.title(CLUB))).toBeTruthy();
    for (const effect of LEAVE_CLUB.effects) expect(screen.getByText(`• ${effect}`)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: LEAVE_CLUB.action }));
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect(api.removeMember).toHaveBeenCalledWith(CLUB_ID, expect.any(String));
    await endedOnPhone(db);
  });
});

describe.each(PHONE_OSES)('on %s', (os) => {
  onPhoneHooks(os);

  it('the only admin is told first to make another admin, from the roster on this phone', async () => {
    const others = [rosterMember(2, 'Ruth', 'RK', 'member')];
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID, others });
    await settings(api);
    await fireEvent.press(screen.getByRole('button', { name: LEAVE_ROW }));
    const words = clubEndRefusalWords('soleAdmin', places);
    expect(await screen.findByText(words.title)).toBeTruthy();
    expect(screen.getByText(words.line)).toBeTruthy();
    expect(screen.queryByRole('button', { name: LEAVE_CLUB.action })).toBeNull();
    expect(api.removeMember).not.toHaveBeenCalled();
  });

  it('while the plan bills, Delete club sends the admin to Billing on the web', async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const { db } = await settings(api);
    await fireEvent.press(screen.getByRole('button', { name: DELETE_ROW }));
    expect(await screen.findByText(DELETE_CLUB.title(CLUB))).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(DELETE_CLUB.typeLabel(CLUB)), CLUB);
    await fireEvent.press(screen.getByRole('button', { name: DELETE_CLUB.action }));
    const words = clubEndRefusalWords('planOn', places);
    expect(await screen.findByText(words.title)).toBeTruthy();
    expect(screen.getByText(words.line)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: clubCopy.section.openBilling }));
    expect(openURL).toHaveBeenCalledWith(expect.stringContaining('billing'));
    expect((await loadClubs(db)).map((club) => club.role)).toEqual(['admin']);
    openURL.mockRestore();
  });
});

describe.each(PHONE_OSES)('on %s', (os) => {
  onPhoneHooks(os);

  it('an admin deletes the club once its name is typed; the radio key for it goes', async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, others: coAdmin() });
    const { db, secrets, done } = await settings(api);
    await waitFor(async () => expect(await loadAdminClubKeys(secrets)).toHaveProperty(CLUB_ID));
    await fireEvent.press(screen.getByRole('button', { name: DELETE_ROW }));
    for (const effect of DELETE_CLUB.effects)
      expect(await screen.findByText(`• ${effect}`)).toBeTruthy();
    const button = screen.getByRole('button', { name: DELETE_CLUB.action });
    const name = screen.getByLabelText(DELETE_CLUB.typeLabel(CLUB));
    await fireEvent.changeText(name, 'Oak');
    expect(button).toBeDisabled();
    await fireEvent.changeText(name, 'oak ridge');
    expect(button).toBeEnabled();
    await fireEvent.press(button);
    await waitFor(() => expect(done).toHaveBeenCalledTimes(1));
    expect(api.deleteClub).toHaveBeenCalledWith(CLUB_ID);
    await endedOnPhone(db);
    expect(await loadAdminClubKeys(secrets)).toEqual({});
  });

  it('with no signal, says so in place and stays open; nothing changes', async () => {
    const options = { onRoster: true, featuresUntil: PAID, others: coAdmin(), offline: false };
    const api = fakeClubApi(options);
    const { db, done } = await settings(api);
    options.offline = true;
    await fireEvent.press(screen.getByRole('button', { name: LEAVE_ROW }));
    await fireEvent.press(await screen.findByRole('button', { name: LEAVE_CLUB.action }));
    expect(await screen.findByText(LEAVE_CLUB.needsSignal)).toBeTruthy();
    expect(screen.getByRole('button', { name: LEAVE_CLUB.action })).toBeTruthy();
    expect(done).not.toHaveBeenCalled();
    expect((await loadClubs(db)).map((club) => club.role)).toEqual(['member']);
  });
});
