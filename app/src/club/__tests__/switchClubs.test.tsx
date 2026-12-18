// The club switcher and Create another club on the Club tab (job A19), and Create club with no
// club yet (job A02), on iOS and Android alike:
// the account's clubs with their roles, a tap shows another (kept on this phone, offline, the
// radio untouched), Create another club in the web admin's words and its refusals (no signal, the
// club limit), and the fall back once the club shown is left. In-memory database and the fake
// club service.
import {
  CLUB_LIMIT_REACHED,
  CLUB_SWITCHER,
  CLUBS_PER_USER_MAX,
  checkClubCreate,
  ClubApiRequestError,
  CREATE_CLUB,
  NO_CONNECTION,
} from '@huntclub/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import { clubWrapper } from '../../test-utils/clubFixture';
import { asPhone } from '../../test-utils/platform';
import {
  CLUB_ID,
  fakeClubApi,
  fakeClubsApi,
  fakeSession,
  memorySecureStorage,
  USER_ID,
} from '../../test-utils/fakeClubApi';
import { ClubSection } from '../ClubSection';
import { clubCopy } from '../copy';
import { loadCurrentClubId, loadRadioClubId } from '../store';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const NOW = Date.parse('2026-11-26T12:00:00Z');
const PINE = '00000000-0000-4000-8000-0000000c0de2';
const copy = clubCopy.section;

/** Oak Ridge, which this account made and runs, and Pine Hollow, where it is a member. */
const twoClubs = () =>
  fakeClubsApi(
    fakeClubApi({ onRoster: true, admin: true, createdBy: USER_ID }),
    fakeClubApi({ onRoster: true, clubId: PINE, name: 'Pine Hollow' }),
  );

/** The Club tab, signed in, once its first sync is done; `db` is the phone's. */
async function clubTab(api: ReturnType<typeof fakeClubsApi>) {
  const view = await clubWrapper(
    { session: fakeSession(true), api, secrets: memorySecureStorage() },
    () => NOW,
  );
  const shown = await render(view.wrap(<ClubSection now={() => NOW} />));
  await screen.findByRole('header', { name: CLUB_SWITCHER.clubs });
  return { ...view, ...shown };
}

/** The club the Club tab shows: its header. */
const header = (name: string) => screen.findByRole('header', { name });

/** Opens Create another club (or, with no club yet, Create club: `row`) and fills it in. */
async function fillCreate(name: string, row: string = CLUB_SWITCHER.createAnother) {
  await fireEvent.press(await screen.findByRole('button', { name: row }));
  expect(await screen.findByText(CREATE_CLUB.description)).toBeTruthy();
  expect(screen.getByText(CREATE_CLUB.next(copy.places.billing))).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText(CREATE_CLUB.clubName), name);
  await fireEvent.changeText(screen.getByLabelText(CREATE_CLUB.yourName), 'Max Hunter');
  await fireEvent.changeText(screen.getByLabelText(CREATE_CLUB.yourInitials), 'MH');
  // The sheet's button (with no club yet, the row behind it reads Create club too).
  await fireEvent.press(
    within(screen.getByTestId('sheet')).getByRole('button', { name: CREATE_CLUB.action }),
  );
}

/** Every case runs as an iPhone and as an Android phone: equal features on both. */
const PLATFORMS = ['ios', 'android'] as const;
afterEach(() => jest.restoreAllMocks());

it.each(PLATFORMS)(
  '%s: lists the clubs with your role; a tap shows another, kept here, the radio untouched',
  async (os) => {
    asPhone(os);
    const { db } = await clubTab(twoClubs());
    expect(await header('Oak Ridge')).toBeTruthy();
    expect(
      screen.getByLabelText(`Oak Ridge. ${copy.role.admin}, ${CLUB_SWITCHER.current}`),
    ).toBeTruthy();
    const radio = await loadRadioClubId(db);

    await fireEvent.press(
      screen.getByRole('button', {
        name: `${CLUB_SWITCHER.label}: Pine Hollow. ${copy.role.member}`,
      }),
    );
    expect(await header('Pine Hollow')).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Oak Ridge' })).toBeNull();
    expect(await loadCurrentClubId(db)).toBe(PINE);
    // A member's club: no admin rows.
    expect(screen.queryByText(copy.invite)).toBeNull();
    // Choosing a club to look at changes no channel: the radio stays with its club.
    expect(await loadRadioClubId(db)).toBe(radio);
    expect(screen.getByText(copy.useOnRadio)).toBeTruthy();
  },
);

it.each(PLATFORMS)('%s: puts the shown club’s identity header above the switcher', async (os) => {
  asPhone(os);
  await clubTab(twoClubs());
  await header('Oak Ridge');
  const headers = screen.getAllByRole('header').map((node) => node.props.children as string);
  expect(headers.indexOf('Oak Ridge')).toBeLessThan(headers.indexOf(CLUB_SWITCHER.clubs));
  expect(screen.getAllByTestId('club-identity')).toHaveLength(1);
});

it.each(PLATFORMS)('%s: opens on the club chosen last, and switches with no signal', async (os) => {
  asPhone(os);
  const api = twoClubs();
  const { db, unmount } = await clubTab(api);
  await fireEvent.press(
    screen.getByRole('button', { name: new RegExp(`^${CLUB_SWITCHER.label}: Pine Hollow`) }),
  );
  expect(await header('Pine Hollow')).toBeTruthy();
  await unmount();

  // The same phone opened again with no signal: the club chosen, then back to Oak Ridge.
  const offline = await clubWrapper(
    {
      session: fakeSession(true),
      api: fakeClubApi({ offline: true }),
      secrets: memorySecureStorage(),
    },
    () => NOW,
    db,
  );
  await render(offline.wrap(<ClubSection now={() => NOW} />));
  expect(await header('Pine Hollow')).toBeTruthy();
  await fireEvent.press(
    screen.getByRole('button', { name: new RegExp(`^${CLUB_SWITCHER.label}: Oak Ridge`) }),
  );
  expect(await header('Oak Ridge')).toBeTruthy();
});

it.each(PLATFORMS)(
  '%s: creates another club in the web admin words; it is then the club shown',
  async (os) => {
    asPhone(os);
    const api = twoClubs();
    const { db } = await clubTab(api);
    await fillCreate('Cedar Bottom');
    await waitFor(() =>
      expect(api.createClub).toHaveBeenCalledWith({
        club: expect.objectContaining({ name: 'Cedar Bottom' }),
        admin: { displayName: 'Max Hunter', initials: 'MH' },
      }),
    );
    expect(await header('Cedar Bottom')).toBeTruthy();
    expect(screen.getByLabelText(new RegExp(`^Cedar Bottom. ${copy.role.admin}, `))).toBeTruthy();
    // The radio stays with Oak Ridge, kept by id, though Cedar Bottom lists first now.
    expect(await loadRadioClubId(db)).toBe(CLUB_ID);
  },
);

it.each(PLATFORMS)(
  '%s: first sign-in, no club yet: Create club opens the same form; the club made is shown (A02)',
  async (os) => {
    asPhone(os);
    // Signed in, on no club's roster: nothing to list yet.
    const api = fakeClubsApi(fakeClubApi({ onRoster: false }));
    const view = await clubWrapper(
      { session: fakeSession(true), api, secrets: memorySecureStorage() },
      () => NOW,
    );
    await render(view.wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(copy.none)).toBeTruthy();
    expect(screen.queryByRole('button', { name: CLUB_SWITCHER.createAnother })).toBeNull();
    await fillCreate('Cedar Bottom', CREATE_CLUB.action);
    await waitFor(() =>
      expect(api.createClub).toHaveBeenCalledWith({
        club: expect.objectContaining({ name: 'Cedar Bottom' }),
        admin: { displayName: 'Max Hunter', initials: 'MH' },
      }),
    );
    expect(await header('Cedar Bottom')).toBeTruthy();
    // One club now: the row reads Create another club (A19).
    expect(screen.getByRole('button', { name: CLUB_SWITCHER.createAnother })).toBeTruthy();
  },
);

it.each(PLATFORMS)('%s: says what the form needs before sending it', async (os) => {
  asPhone(os);
  const api = twoClubs();
  await clubTab(api);
  await fireEvent.press(await screen.findByRole('button', { name: CLUB_SWITCHER.createAnother }));
  await fireEvent.press(await screen.findByRole('button', { name: CREATE_CLUB.action }));
  const checked = checkClubCreate({ name: '', displayName: '', initials: '' });
  if (checked.ok) throw new Error('an empty form is refused');
  expect(await screen.findByText(checked.problems['club.name']!)).toBeTruthy();
  expect(api.createClub).not.toHaveBeenCalled();
});

it.each(PLATFORMS)(
  `%s: at ${CLUBS_PER_USER_MAX} clubs made, says so in place of Create another club`,
  async (os) => {
    asPhone(os);
    const made = (n: number) =>
      fakeClubApi({
        onRoster: true,
        admin: true,
        createdBy: USER_ID,
        clubId: `00000000-0000-4000-8000-0000000c0d0${n}`,
        name: `Club ${n}`,
      });
    await clubTab(fakeClubsApi(made(1), made(2), made(3)));
    expect(await screen.findByLabelText(CLUB_LIMIT_REACHED)).toBeTruthy();
    expect(screen.queryByRole('button', { name: CLUB_SWITCHER.createAnother })).toBeNull();
  },
);

it.each(PLATFORMS)(
  '%s: says the club limit when the club service refuses, and stays open',
  async (os) => {
    asPhone(os);
    const api = twoClubs();
    api.createClub.mockRejectedValueOnce(new ClubApiRequestError('club_limit', 409));
    await clubTab(api);
    await fillCreate('Cedar Bottom');
    expect(await screen.findByText(CLUB_LIMIT_REACHED)).toBeTruthy();
    expect(screen.getByLabelText(CREATE_CLUB.clubName)).toBeTruthy();
  },
);

it.each(PLATFORMS)(
  '%s: needs signal to create: says so in the words used everywhere',
  async (os) => {
    asPhone(os);
    const api = twoClubs();
    api.createClub.mockRejectedValueOnce(new ClubApiRequestError('network', 0));
    await clubTab(api);
    await fillCreate('Cedar Bottom');
    expect(await screen.findByText(NO_CONNECTION)).toBeTruthy();
  },
);

it.each(PLATFORMS)('%s: falls back to another club once the club shown is left', async (os) => {
  asPhone(os);
  const api = twoClubs();
  const { db } = await clubTab(api);
  await fireEvent.press(
    screen.getByRole('button', { name: new RegExp(`^${CLUB_SWITCHER.label}: Pine Hollow`) }),
  );
  expect(await header('Pine Hollow')).toBeTruthy();
  // Taken off Pine Hollow's roster elsewhere: the next sync ends it here.
  const pine = (await api.listMyClubs()).filter((m) => m.club.id !== PINE);
  jest.spyOn(api, 'listMyClubs').mockResolvedValue(pine);
  await fireEvent.press(screen.getByRole('button', { name: copy.sync }));
  expect(await header('Oak Ridge')).toBeTruthy();
  expect(await loadCurrentClubId(db)).toBeNull();
});
