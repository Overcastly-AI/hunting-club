// The Club tab in club mode, on an in-memory database and a fake club API (no network, no
// native modules).
import {
  ACCOUNT_DELETION,
  CLUB_SETTINGS,
  CLUB_SWITCHER,
  ClubApiRequestError,
  RESET_CLUB_KEY,
} from '@huntclub/shared';
import { Fragment } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  OTHER_USER_ID,
  USER_ID,
} from '../../test-utils/fakeClubApi';
import { joinedClubScreen, NOW, clubScreen } from '../../test-utils/clubScreens';
import { StyleSheet } from 'react-native';
import { uiThemes } from '@huntclub/design';
import { router } from 'expo-router';

import { boardCopy } from '../../board/copy';
import { ClubSection } from '../ClubSection';
import { clubCopy } from '../copy';
import { queueStand } from '../edits';
import { queueNameSync } from '../nameSync';
import { loadOutbox } from '../outbox';
import { loadRefusedEdits, NOT_KEPT, recordRefusal, REFUSAL_DISMISS } from '../refusals';
import { SIGN_IN_ROUTE } from '../routes';
import { loadClubs } from '../store';
import { syncClub } from '../sync';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

it('shows how to join when the phone has no club (free user: no API calls)', async () => {
  const api = fakeClubApi();
  const { wrap } = await clubScreen({
    session: fakeSession(false),
    api,
    secrets: memorySecureStorage(),
  });
  await render(wrap(<ClubSection now={() => NOW} />));
  expect(await screen.findByText(clubCopy.section.none)).toBeTruthy();
  expect(screen.getByText(clubCopy.section.signIn)).toBeTruthy();
  expect(api.listMyClubs).not.toHaveBeenCalled();
});

it('shows a club joined offline as pending until sign-in', async () => {
  const { wrap } = await joinedClubScreen({ session: fakeSession(false), api: fakeClubApi() });
  await render(wrap(<ClubSection now={() => NOW} />));
  expect(await screen.findByText(clubCopy.section.pending)).toBeTruthy();
});

it('when signed in, syncs on open and shows club mode with features on', async () => {
  const api = fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z' });
  const { wrap } = await joinedClubScreen({ session: fakeSession(true), api });
  await render(wrap(<ClubSection now={() => NOW} />));
  expect(await screen.findByText('Oak Ridge')).toBeTruthy();
  expect(screen.getByText(clubCopy.section.role.member)).toBeTruthy();
  expect(screen.getByText(clubCopy.section.featuresOpen)).toBeTruthy();
  expect(api.redeemInvite).toHaveBeenCalledTimes(1);
});

describe('the Club tab as a list (UI review 2026-12-04)', () => {
  /** Rows the club account offers, by spoken name; each a 48 list row, never a full-width button. */
  const accountRows = () =>
    screen.getAllByRole('button').map((node) => {
      const box = StyleSheet.flatten(node.props.style) as Record<string, unknown>;
      expect([box.minHeight, box.borderWidth]).toEqual([uiThemes.dark.control.listRow, undefined]);
      return node.props.accessibilityLabel as string;
    });

  it('never offers Sign in once signed in: Update club info, Sign out and Delete account rows instead', async () => {
    const { wrap } = await joinedClubScreen({
      session: fakeSession(true),
      api: fakeClubApi({ admin: true, featuresUntil: '2027-09-01T00:00:00.000Z' }),
    });
    await render(wrap(<ClubSection now={() => NOW} />));
    // The header: the club's name, the role and whether its features are on.
    expect(await screen.findByRole('header', { name: 'Oak Ridge' })).toBeTruthy();
    expect(await screen.findByText(clubCopy.section.role.admin)).toBeTruthy();
    expect(screen.getByText(clubCopy.section.featuresOpen)).toBeTruthy();
    expect(screen.getByRole('header', { name: clubCopy.section.account })).toBeTruthy();
    expect(screen.queryByText(clubCopy.section.signIn)).toBeNull();
    await screen.findByText(clubCopy.section.memberCount(1));
    expect(accountRows()).toEqual([
      // Edit club first, under the club's header (UI Director, 2026-12-11).
      `${CLUB_SETTINGS.open}. ${CLUB_SETTINGS.openHint}`,
      `${clubCopy.section.members}. ${clubCopy.section.memberCount(1)}`,
      `${clubCopy.section.invite}. ${clubCopy.section.inviteHint}`,
      `${clubCopy.section.webAdmin}. ${clubCopy.section.webAdminHint}`,
      expect.stringMatching(/^Edit club map/),
      `${boardCopy.title}. ${boardCopy.entryHint}`,
      `${RESET_CLUB_KEY.action}. ${RESET_CLUB_KEY.hint}`,
      clubCopy.section.sync,
      CLUB_SWITCHER.createAnother,
      clubCopy.section.signOut,
      `${ACCOUNT_DELETION.action}. ${ACCOUNT_DELETION.hint}`,
    ]);
  });

  it('signed out, says so and offers Sign in as a row that opens the sign-in screen', async () => {
    const { wrap } = await joinedClubScreen({ session: fakeSession(false), api: fakeClubApi() });
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(clubCopy.section.signedOut)).toBeTruthy();
    expect(accountRows()).toEqual([clubCopy.section.signIn]);
    await fireEvent.press(screen.getByRole('button', { name: clubCopy.section.signIn }));
    expect(router.push).toHaveBeenCalledWith(SIGN_IN_ROUTE);
  });
});

it("hides another account's club after a user switch, keeps it saved, and shows it again for its own account", async () => {
  const session = fakeSession(true, OTHER_USER_ID);
  // The first account (USER_ID) joined and synced Oak Ridge on this phone.
  const { db, wrap } = await joinedClubScreen({ session, api: fakeClubApi() });
  await syncClub(db, fakeClubApi(), CLUB_ID, NOW);

  const view = await render(wrap(<ClubSection now={() => NOW} />));
  expect(await screen.findByText(clubCopy.section.none)).toBeTruthy();
  expect(screen.queryByText('Oak Ridge')).toBeNull();
  expect((await loadClubs(db)).map((c) => c.name)).toEqual(['Oak Ridge']); // kept, only hidden

  session.user = async () => ({ userId: USER_ID }); // its own account signs back in
  // A fresh provider (keyed), as after signing in: it reads the clubs again.
  await view.rerender(<Fragment key="again">{wrap(<ClubSection now={() => NOW} />)}</Fragment>);
  expect(await screen.findByText('Oak Ridge')).toBeTruthy();
});

describe('a queued map edit the club refused in a background sync', () => {
  it('shows on the Club tab what did not save and why until OK, and is not sent again', async () => {
    const synced = fakeClubApi({ admin: true });
    // The club has since made this admin a member (still on its roster): the club API refuses
    // map edits.
    const cloud = fakeClubApi({ onRoster: true });
    const { db, wrap } = await joinedClubScreen({ session: fakeSession(true), api: cloud });
    await syncClub(db, synced, CLUB_ID, NOW);
    const blind = { name: 'Field Blind', type: 'ground_blind' as const, lat: 40, lon: -90 };
    await queueStand(db, CLUB_ID, { fields: blind }, NOW);

    await render(wrap(<ClubSection now={() => NOW} />));
    const title = 'Stand “Field Blind” not saved';
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.getByText(`Only club admins can change the stand. ${NOT_KEPT}`)).toBeTruthy();
    expect(cloud.createStand).toHaveBeenCalledTimes(1);
    expect(await loadOutbox(db, ['stand'])).toEqual([]);

    // OK, spoken with what it dismisses, clears it for good.
    const ok = screen.getByLabelText(REFUSAL_DISMISS.spoken(title));
    expect(ok).toBeTruthy();
    await fireEvent.press(ok);
    await waitFor(() => expect(screen.queryByText(title)).toBeNull());
    expect(await loadRefusedEdits(db)).toEqual([]);
  });

  it("shows nothing for another club's refusals", async () => {
    const { db, wrap } = await joinedClubScreen({ session: fakeSession(true), api: fakeClubApi() });
    await syncClub(db, fakeClubApi({ admin: true }), CLUB_ID, NOW);
    const other = '00000000-0000-4000-8000-0000000000ff';
    await recordRefusal(
      db,
      { key: `line:${other}`, clubId: other, kind: 'propertyLine', deleted: false, name: null },
      new ClubApiRequestError('forbidden', 403),
      NOW,
    );
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText('Oak Ridge')).toBeTruthy();
    expect(screen.queryByText('Property line not saved')).toBeNull();
  });
});

it('shows a renamed name the club refused in the same place, why in its words, until OK', async () => {
  // The club lapsed after this hunter synced it: it refuses the new name.
  const cloud = fakeClubApi({ onRoster: true });
  cloud.updateMemberProfile.mockRejectedValue(new ClubApiRequestError('club_inactive', 403));
  const { db, wrap } = await joinedClubScreen({ session: fakeSession(true), api: cloud });
  await syncClub(db, fakeClubApi(), CLUB_ID, NOW);
  await queueNameSync(db, { displayName: 'Jake Smith', initials: 'JS' }, USER_ID, NOW);

  await render(wrap(<ClubSection now={() => NOW} />));
  const title = 'Name “Jake Smith” not saved';
  expect(await screen.findByText(title)).toBeTruthy();
  expect(screen.getByText('Club features are paused until the club renews.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(REFUSAL_DISMISS.spoken(title)));
  await waitFor(() => expect(screen.queryByText(title)).toBeNull());
  expect(await loadRefusedEdits(db)).toEqual([]);
});

it('says a club that took this account off its roster is radio only: no role, features or name sent (owner bug 2026-12-06)', async () => {
  const cloud = fakeClubApi(); // GET /me/clubs no longer lists the club
  const { db, wrap } = await joinedClubScreen({ session: fakeSession(true), api: cloud });
  await syncClub(db, fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z' }), CLUB_ID, NOW);
  await queueNameSync(db, { displayName: 'Kelsey Jones', initials: 'KJ' }, USER_ID, NOW);

  await render(wrap(<ClubSection now={() => NOW} />));
  expect(await screen.findByText(clubCopy.section.notOnRoster)).toBeTruthy();
  expect(screen.queryByText(clubCopy.section.role.member)).toBeNull();
  expect(screen.queryByText(clubCopy.section.featuresOpen)).toBeNull();
  expect(screen.queryByText(clubCopy.section.members)).toBeNull();
  expect(cloud.updateMemberProfile).not.toHaveBeenCalled();
  expect(await loadRefusedEdits(db)).toEqual([]);
});
