// Club mode on the Club tab and the join screen, on an in-memory database and a
// fake club API (no network, no native modules).
import {
  ACCOUNT_DELETION,
  CLUB_DETAILS_PROBLEMS,
  CLUB_SETTINGS,
  CLUB_SWITCHER,
  ClubApiRequestError,
  LOCATION_POLICY_LABELS,
  LOCATION_POLICY_SET_BY_ADMIN,
  RESET_CLUB_KEY,
  SHOW_EXACT_LOCATION,
  ZONE_ONLY_RESET_PROMPT,
  zoneOnlyWaitsFor,
} from '@huntclub/shared';
import { seededRandom } from '@huntclub/mesh/testing';
import { Fragment } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { saveProfile } from '../../db/appState';
import { clubWrapper } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  clubJoinUrl,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  partyJoinUrl,
  USER_ID,
} from '../../test-utils/fakeClubApi';
import { StyleSheet, Text } from 'react-native';
import { uiThemes } from '@huntclub/design';
import { router } from 'expo-router';

import { boardCopy } from '../../board/copy';
import { ClubDetailsScreen } from '../ClubDetailsScreen';
import { ClubSection } from '../ClubSection';
import { useClub } from '../ClubProvider';
import { useClubEntitlement } from '../entitlement';
import type { ClubServices } from '../ClubProvider';
import { JoinClubScreen } from '../JoinClubScreen';
import { nameCopy } from '../../profile/copy';
import { clubCopy } from '../copy';
import { editCopy } from '../edit/copy';
import { queueStand } from '../edits';
import { queueNameSync } from '../nameSync';
import { loadOutbox } from '../outbox';
import { loadRefusedEdits, NOT_KEPT, recordRefusal, REFUSAL_DISMISS } from '../refusals';
import { CLUB_DETAILS_ROUTE, SIGN_IN_ROUTE } from '../routes';
import { loadAdminClubKeys, loadClubs, saveRadioClubId } from '../store';
import { joinClubFromLink, syncClub } from '../sync';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const NOW = Date.parse('2026-11-26T12:00:00Z');

const setup = (services: ClubServices) => clubWrapper(services, () => NOW);

it('shows how to join when the phone has no club (free user: no API calls)', async () => {
  const api = fakeClubApi();
  const { wrap } = await setup({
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
  const { db, wrap } = await setup({
    session: fakeSession(false),
    api: fakeClubApi(),
    secrets: memorySecureStorage(),
  });
  await joinClubFromLink(
    db,
    memorySecureStorage(),
    clubJoinUrl(),
    { displayName: 'Max', initials: 'MX' },
    NOW,
  );
  await render(wrap(<ClubSection now={() => NOW} />));
  expect(await screen.findByText(clubCopy.section.pending)).toBeTruthy();
});

it('when signed in, syncs on open and shows club mode with features on', async () => {
  const api = fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z' });
  const { db, wrap } = await setup({
    session: fakeSession(true),
    api,
    secrets: memorySecureStorage(),
  });
  await joinClubFromLink(
    db,
    memorySecureStorage(),
    clubJoinUrl(),
    { displayName: 'Max', initials: 'MX' },
    NOW,
  );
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
    const { db, wrap } = await setup({
      session: fakeSession(true),
      api: fakeClubApi({ admin: true, featuresUntil: '2027-09-01T00:00:00.000Z' }),
      secrets: memorySecureStorage(),
    });
    await joinClubFromLink(
      db,
      memorySecureStorage(),
      clubJoinUrl(),
      { displayName: 'Max', initials: 'MX' },
      NOW,
    );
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
    const { db, wrap } = await setup({
      session: fakeSession(false),
      api: fakeClubApi(),
      secrets: memorySecureStorage(),
    });
    await joinClubFromLink(
      db,
      memorySecureStorage(),
      clubJoinUrl(),
      { displayName: 'Max', initials: 'MX' },
      NOW,
    );
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(clubCopy.section.signedOut)).toBeTruthy();
    expect(accountRows()).toEqual([clubCopy.section.signIn]);
    await fireEvent.press(screen.getByRole('button', { name: clubCopy.section.signIn }));
    expect(router.push).toHaveBeenCalledWith(SIGN_IN_ROUTE);
  });
});

it("hides another account's club after a user switch, keeps it saved, and shows it again for its own account", async () => {
  const session = fakeSession(true, '00000000-0000-4000-8000-0000000000bb');
  const { db, wrap } = await setup({ session, api: fakeClubApi(), secrets: memorySecureStorage() });
  // The first account (USER_ID) joined and synced Oak Ridge on this phone.
  await joinClubFromLink(
    db,
    memorySecureStorage(),
    clubJoinUrl(),
    { displayName: 'Max', initials: 'MX' },
    NOW,
  );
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

/** What the radio and the paid features get from the club layer, as text. */
function RadioProbe() {
  const { radioClub, hiddenClubChannels } = useClub();
  const paid = useClubEntitlement();
  return (
    <Text>
      {`radio:${radioClub?.clubId ?? 'none'} key:${radioClub?.channelSet ? 'yes' : 'no'} hidden:${hiddenClubChannels.length} paid:${paid ? 'yes' : 'no'}`}
    </Text>
  );
}

it("the radio's club channel and paid features follow the signed-in account", async () => {
  const secrets = memorySecureStorage();
  const session = fakeSession(true, '00000000-0000-4000-8000-0000000000bb');
  // No signal: what shows is only what this phone has saved.
  const { db, wrap } = await setup({ session, api: fakeClubApi({ offline: true }), secrets });
  // Account A (USER_ID) joined Oak Ridge (its key in the keystore) and synced paid features.
  await joinClubFromLink(db, secrets, clubJoinUrl(), { displayName: 'Max', initials: 'MX' }, NOW);
  await syncClub(db, fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z' }), CLUB_ID, NOW);

  // B is signed in and has no club: no club on the radio, A's key only as hidden, no paid features.
  const view = await render(wrap(<RadioProbe />));
  expect(await screen.findByText('radio:none key:no hidden:1 paid:no')).toBeTruthy();

  // A comes back: its club, key and features again.
  session.user = async () => ({ userId: USER_ID });
  await view.rerender(<Fragment key="a">{wrap(<RadioProbe />)}</Fragment>);
  expect(await screen.findByText(`radio:${CLUB_ID} key:yes hidden:0 paid:yes`)).toBeTruthy();
});

it("paid features follow the radio's club, never another club's plan (audit: firstPaid)", async () => {
  const secrets = memorySecureStorage();
  const { db, wrap } = await setup({
    session: fakeSession(true),
    api: fakeClubApi({ offline: true }),
    secrets,
  });
  const profile = { displayName: 'Max', initials: 'MX' };
  // Oak Ridge is paid; a second club, unpaid (never synced), is joined last, so the radio hunts
  // with it.
  await joinClubFromLink(db, secrets, clubJoinUrl(), profile, NOW);
  await syncClub(db, fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z' }), CLUB_ID, NOW);
  const unpaid = '7d2c9a10-0000-4000-8000-00000000000f';
  const key = Buffer.from(seededRandom(9)(32)).toString('base64');
  await joinClubFromLink(
    db,
    secrets,
    clubJoinUrl(unpaid, undefined, 'Pine Hollow', key),
    profile,
    NOW,
  );

  const view = await render(wrap(<RadioProbe />));
  expect(await screen.findByText(`radio:${unpaid} key:yes hidden:0 paid:no`)).toBeTruthy();

  // Oak Ridge back on the radio: its plan again.
  await saveRadioClubId(db, CLUB_ID);
  await view.rerender(<Fragment key="oak">{wrap(<RadioProbe />)}</Fragment>);
  expect(await screen.findByText(`radio:${CLUB_ID} key:yes hidden:0 paid:yes`)).toBeTruthy();
});

it('with no club on the phone, the radio has no club and nothing hidden', async () => {
  const { wrap } = await setup({
    session: fakeSession(true),
    api: fakeClubApi(),
    secrets: memorySecureStorage(),
  });
  await render(wrap(<RadioProbe />));
  expect(await screen.findByText('radio:none key:no hidden:0 paid:no')).toBeTruthy();
});

describe('a second phone joining (owner bug 2026-12-05: no error text, could not join)', () => {
  const joinedOffline = async (services: ClubServices) => {
    const fixture = await setup(services);
    await joinClubFromLink(
      fixture.db,
      memorySecureStorage(),
      clubJoinUrl(),
      { displayName: 'Max', initials: 'MX' },
      NOW,
    );
    return fixture;
  };

  it('says on the Club tab why the club refused the invite and what to do, not "could not reach"', async () => {
    const { wrap } = await joinedOffline({
      session: fakeSession(true),
      api: fakeClubApi({ redeemRefusal: 'club_inactive' }),
      secrets: memorySecureStorage(),
    });
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(clubCopy.section.notAdded)).toBeTruthy();
    expect(screen.getByText(clubCopy.section.inviteRefused('club_inactive'))).toBeTruthy();
    expect(screen.queryByText(clubCopy.section.pending)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: clubCopy.section.sync }));
    await waitFor(() => expect(screen.queryByText(clubCopy.section.syncing)).toBeNull());
    expect(screen.queryByText(clubCopy.section.syncFailed)).toBeNull();
    expect(screen.getByText(clubCopy.section.inviteRefused('club_inactive'))).toBeTruthy();
  });

  it('signed in with no signal yet, never asks to sign in again', async () => {
    const { wrap } = await joinedOffline({
      session: fakeSession(true),
      api: fakeClubApi({ offline: true }),
      secrets: memorySecureStorage(),
    });
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(clubCopy.section.pendingSignedIn)).toBeTruthy();
    expect(screen.queryByText(clubCopy.section.pending)).toBeNull();
  });

  it('every refusal names a next step and says the radio still works', () => {
    for (const reason of [
      'invite_not_found',
      'invite_expired',
      'invite_used_up',
      'club_inactive',
      'club_full',
      'member_removed',
    ] as const) {
      expect(clubCopy.section.inviteRefused(reason)).toMatch(/Ask your club admin/);
      expect(clubCopy.section.inviteRefused(reason)).toMatch(/radio already works/);
    }
  });

  it('signed in, the join screen says at once why the club refused the code', async () => {
    const { wrap } = await setup({
      session: fakeSession(true),
      api: fakeClubApi({ redeemRefusal: 'invite_expired' }),
      secrets: memorySecureStorage(),
    });
    await typeNameOnJoin(wrap);
    await fireEvent.press(await screen.findByRole('button', { name: clubCopy.join.join }));
    expect(await screen.findByText(clubCopy.join.joined)).toBeTruthy();
    expect(await screen.findByText(clubCopy.section.inviteRefused('invite_expired'))).toBeTruthy();
    expect(screen.queryByText(clubCopy.join.signInToFinish)).toBeNull();
  });

  it('signed out, the join screen says the one step left before Sign in to finish joining', async () => {
    const { wrap } = await setup({
      session: fakeSession(false),
      api: fakeClubApi(),
      secrets: memorySecureStorage(),
    });
    await typeNameOnJoin(wrap);
    await fireEvent.press(await screen.findByRole('button', { name: clubCopy.join.join }));
    expect(await screen.findByText(clubCopy.join.signInNext)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: clubCopy.join.signInToFinish }));
    expect(router.replace).toHaveBeenCalledWith(SIGN_IN_ROUTE);
  });

  it('says so when the club cannot be saved on the phone, instead of doing nothing', async () => {
    const secrets = memorySecureStorage();
    secrets.set = jest.fn(async () => {
      throw new Error('keystore unavailable');
    });
    const { wrap } = await setup({ session: fakeSession(false), api: fakeClubApi(), secrets });
    await typeNameOnJoin(wrap);
    await fireEvent.press(await screen.findByRole('button', { name: clubCopy.join.join }));
    expect(await screen.findByText(clubCopy.join.saveFailed)).toBeTruthy();
    expect(screen.queryByText(clubCopy.join.joined)).toBeNull();
  });

  /** Renders the join screen for the Club QR code with the name typed in. */
  async function typeNameOnJoin(wrap: (node: React.ReactElement) => React.ReactElement) {
    await render(wrap(<JoinClubScreen url={clubJoinUrl()} onDone={jest.fn()} />));
    await fireEvent.changeText(screen.getByLabelText(nameCopy.nameLabel), 'Max');
    await fireEvent.changeText(screen.getByLabelText(nameCopy.initialsLabel), 'mx');
  }
});

it('joins from a Club QR code with a name and initials', async () => {
  const api = fakeClubApi();
  const { db, wrap } = await setup({
    session: fakeSession(false),
    api,
    secrets: memorySecureStorage(),
  });
  await render(wrap(<JoinClubScreen url={clubJoinUrl()} onDone={jest.fn()} />));
  await fireEvent.changeText(screen.getByLabelText(nameCopy.nameLabel), 'Max');
  await fireEvent.changeText(screen.getByLabelText(nameCopy.initialsLabel), 'mx');
  await fireEvent.press(screen.getByRole('button', { name: clubCopy.join.join }));
  expect(await screen.findByText(clubCopy.join.joined)).toBeTruthy();
  expect(screen.getByText(clubCopy.join.signInToFinish)).toBeTruthy();
  const row = await db.getFirstAsync<{ pending_initials: string }>(
    'SELECT pending_initials FROM groups',
  );
  expect(row?.pending_initials).toBe('MX');
  expect(api.redeemInvite).not.toHaveBeenCalled();
});

it('prefills the join form with the name from onboarding', async () => {
  const { db, wrap } = await setup({
    session: fakeSession(false),
    api: fakeClubApi(),
    secrets: memorySecureStorage(),
  });
  await saveProfile(db, { displayName: 'Maxine', initials: 'MX' });
  await render(wrap(<JoinClubScreen url={clubJoinUrl()} onDone={jest.fn()} />));
  expect(await screen.findByDisplayValue('Maxine')).toBeTruthy();
  expect(screen.getByDisplayValue('MX')).toBeTruthy();
});

it('sends party QR codes and other links elsewhere', async () => {
  const { wrap } = await setup({
    session: fakeSession(false),
    api: fakeClubApi(),
    secrets: memorySecureStorage(),
  });
  const { rerender } = await render(
    wrap(<JoinClubScreen url={partyJoinUrl()} onDone={jest.fn()} />),
  );
  expect(await screen.findByText(clubCopy.join.notClub)).toBeTruthy();
  await rerender(wrap(<JoinClubScreen url="https://example.com" onDone={jest.fn()} />));
  await waitFor(() => expect(screen.getByText(clubCopy.join.badLink)).toBeTruthy());
});

describe('a queued map edit the club refused in a background sync', () => {
  it('shows on the Club tab what did not save and why until OK, and is not sent again', async () => {
    const synced = fakeClubApi({ admin: true });
    // The club has since made this admin a member: the club API refuses map edits.
    const cloud = fakeClubApi();
    const { db, wrap } = await setup({
      session: fakeSession(true),
      api: cloud,
      secrets: memorySecureStorage(),
    });
    await joinClubFromLink(
      db,
      memorySecureStorage(),
      clubJoinUrl(),
      { displayName: 'Max', initials: 'MX' },
      NOW,
    );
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
    const { db, wrap } = await setup({
      session: fakeSession(true),
      api: fakeClubApi(),
      secrets: memorySecureStorage(),
    });
    await joinClubFromLink(
      db,
      memorySecureStorage(),
      clubJoinUrl(),
      { displayName: 'Max', initials: 'MX' },
      NOW,
    );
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
  const { db, wrap } = await setup({
    session: fakeSession(true),
    api: cloud,
    secrets: memorySecureStorage(),
  });
  const max = { displayName: 'Max', initials: 'MX' };
  await joinClubFromLink(db, memorySecureStorage(), clubJoinUrl(), max, NOW);
  await syncClub(db, fakeClubApi(), CLUB_ID, NOW);
  await queueNameSync(db, { displayName: 'Jake Smith', initials: 'JS' }, NOW);

  await render(wrap(<ClubSection now={() => NOW} />));
  const title = 'Name “Jake Smith” not saved';
  expect(await screen.findByText(title)).toBeTruthy();
  expect(screen.getByText('Club features are paused until the club renews.')).toBeTruthy();
  await fireEvent.press(screen.getByLabelText(REFUSAL_DISMISS.spoken(title)));
  await waitFor(() => expect(screen.queryByText(title)).toBeNull());
  expect(await loadRefusedEdits(db)).toEqual([]);
});

describe('signed in on a phone the club was never scanned on (owner bug 2026-12-05)', () => {
  const PAID = '2027-02-01T00:00:00.000Z';
  /** Signed in with nothing saved on this phone, then the Club tab and the radio probe. */
  async function openSignedIn(api: ReturnType<typeof fakeClubApi>) {
    const { wrap } = await setup({
      session: fakeSession(true),
      api,
      secrets: memorySecureStorage(),
    });
    await render(
      wrap(
        <>
          <ClubSection now={() => NOW} />
          <RadioProbe />
        </>,
      ),
    );
  }

  it("brings the admin's club: its name, role, features, Edit club map and the radio key", async () => {
    await openSignedIn(fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID }));
    expect(await screen.findByRole('header', { name: 'Oak Ridge' })).toBeTruthy();
    expect(screen.getByText(clubCopy.section.role.admin)).toBeTruthy();
    expect(screen.getByText(clubCopy.section.featuresOpen)).toBeTruthy();
    expect(screen.getByText(editCopy.entry)).toBeTruthy();
    expect(screen.getByText(`radio:${CLUB_ID} key:yes hidden:0 paid:yes`)).toBeTruthy();
  });

  it('brings a member their club without Edit club map', async () => {
    await openSignedIn(fakeClubApi({ onRoster: true, featuresUntil: PAID }));
    expect(await screen.findByRole('header', { name: 'Oak Ridge' })).toBeTruthy();
    expect(screen.getByText(clubCopy.section.role.member)).toBeTruthy();
    expect(screen.queryByText(editCopy.entry)).toBeNull();
  });

  it('offline, shows the same as before (no club yet) and Update club info tries again', async () => {
    const options = { onRoster: true, admin: true, featuresUntil: PAID, offline: true };
    const api = fakeClubApi(options);
    await openSignedIn(api);
    await waitFor(() => expect(api.listMyClubs).toHaveBeenCalled());
    expect(screen.getByText(clubCopy.section.none)).toBeTruthy();
    expect(screen.queryByText(clubCopy.section.syncFailed)).toBeNull();
    expect(screen.getByText('radio:none key:no hidden:0 paid:no')).toBeTruthy();
    // Back in signal: the row is there with no club on the phone, and brings the club.
    options.offline = false;
    await fireEvent.press(screen.getByRole('button', { name: clubCopy.section.sync }));
    expect(await screen.findByRole('header', { name: 'Oak Ridge' })).toBeTruthy();
    expect(screen.getByText(editCopy.entry)).toBeTruthy();
  });
});

it('says a club that took this account off its roster is radio only: no role, features or name sent (owner bug 2026-12-06)', async () => {
  const cloud = fakeClubApi(); // GET /me/clubs no longer lists the club
  const { db, wrap } = await setup({
    session: fakeSession(true),
    api: cloud,
    secrets: memorySecureStorage(),
  });
  const max = { displayName: 'Max', initials: 'MX' };
  await joinClubFromLink(db, memorySecureStorage(), clubJoinUrl(), max, NOW);
  await syncClub(db, fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z' }), CLUB_ID, NOW);
  await queueNameSync(db, { displayName: 'Kelsey Jones', initials: 'KJ' }, NOW);

  await render(wrap(<ClubSection now={() => NOW} />));
  expect(await screen.findByText(clubCopy.section.notOnRoster)).toBeTruthy();
  expect(screen.queryByText(clubCopy.section.role.member)).toBeNull();
  expect(screen.queryByText(clubCopy.section.featuresOpen)).toBeNull();
  expect(screen.queryByText(clubCopy.section.members)).toBeNull();
  expect(cloud.updateMemberProfile).not.toHaveBeenCalled();
  expect(await loadRefusedEdits(db)).toEqual([]);
});

describe('two clubs with the same name (audit R8)', () => {
  const NAME = 'UAT Test Club';
  const CLUB_A = '04f40d22-0000-4000-8000-000000000009';
  const CLUB_B = '045585cf-0000-4000-8000-000000000012';
  const profile = { displayName: 'Max', initials: 'MX' };

  it('says which club the radio hunts with, and switches by id', async () => {
    const secrets = memorySecureStorage();
    const { db, wrap } = await setup({ session: fakeSession(false), api: undefined, secrets });
    await joinClubFromLink(db, secrets, clubJoinUrl(CLUB_A, undefined, NAME), profile, NOW);
    await joinClubFromLink(db, secrets, clubJoinUrl(CLUB_B, undefined, NAME), profile, NOW);
    function RadioClubId() {
      return <Text testID="radioClub">{useClub().radioClub?.clubId}</Text>;
    }
    const radioClubId = () => screen.getByTestId('radioClub').props.children as string;
    await render(
      wrap(
        <>
          <ClubSection now={() => NOW} />
          <RadioClubId />
        </>,
      ),
    );

    // Joined last: B, shown. Alike in the switcher, picked by id; showing A changes no channel.
    expect(await screen.findByText(clubCopy.section.onRadio)).toBeTruthy();
    expect(screen.getAllByText(NAME)).toHaveLength(3);
    expect(radioClubId()).toBe(CLUB_B);
    expect(screen.queryByText(clubCopy.section.clubCodeNeeded)).toBeNull();

    await fireEvent.press(screen.getByLabelText(`${CLUB_SWITCHER.label}: ${NAME}`));
    expect(await screen.findByText(clubCopy.section.useOnRadio)).toBeTruthy();
    expect(radioClubId()).toBe(CLUB_B);
    await fireEvent.press(screen.getByText(clubCopy.section.useOnRadio));
    await waitFor(() => expect(radioClubId()).toBe(CLUB_A));
    expect(await screen.findByText(clubCopy.section.onRadio)).toBeTruthy();
  });

  it('shows no radio rows with one club, but says when its Club QR code is still needed', async () => {
    const secrets = memorySecureStorage();
    const { db, wrap } = await setup({ session: fakeSession(false), api: undefined, secrets });
    // Saved on this phone without its Club QR code (another phone's keystore).
    await joinClubFromLink(db, memorySecureStorage(), clubJoinUrl(CLUB_A), profile, NOW);
    await render(wrap(<ClubSection now={() => NOW} />));

    expect(await screen.findByText(clubCopy.section.clubCodeNeeded)).toBeTruthy();
    expect(screen.queryByText(clubCopy.section.onRadio)).toBeNull();
    expect(screen.queryByText(clubCopy.section.useOnRadio)).toBeNull();
  });
});

describe('Location sharing (Milestone 17)', () => {
  const PAID = '2027-02-01T00:00:00.000Z';
  async function open(api: ReturnType<typeof fakeClubApi>, secrets = memorySecureStorage()) {
    const view = await setup({
      session: fakeSession(true),
      api,
      secrets,
      random: seededRandom(11),
    });
    await render(view.wrap(<ClubSection now={() => NOW} />));
    await screen.findByRole('header', { name: 'Oak Ridge' });
    return view;
  }

  it('a member reads the policy their admin set, and cannot change it', async () => {
    await open(fakeClubApi({ onRoster: true, featuresUntil: PAID }));
    expect(screen.getByText(LOCATION_POLICY_LABELS.exact)).toBeTruthy();
    expect(screen.getByText(new RegExp(LOCATION_POLICY_SET_BY_ADMIN))).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    // Under Exact, nobody can choose zone only: no switch.
    expect(screen.queryByText(SHOW_EXACT_LOCATION)).toBeNull();
  });

  it('an admin picks Zone only; then everyone has their own Show my exact location', async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID });
    const { db } = await open(api);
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
    await open(api, secrets);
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

  it("says why the club won't take Zone only yet (members' apps), in the club's words", async () => {
    const api = fakeClubApi({ onRoster: true, admin: true, featuresUntil: PAID, zoneOnlyWaits: 2 });
    await open(api);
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
  const PAID = '2027-02-01T00:00:00.000Z';
  async function open(api: ReturnType<typeof fakeClubApi>) {
    const view = await setup({
      session: fakeSession(true),
      api,
      secrets: memorySecureStorage(),
      random: seededRandom(12),
    });
    await render(view.wrap(<ClubSection now={() => NOW} />));
    await screen.findByRole('header', { name: 'Oak Ridge' });
    return view;
  }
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
  const PAID = '2027-02-01T00:00:00.000Z';
  const words = CLUB_SETTINGS.details;
  const editRow = `${CLUB_SETTINGS.open}. ${CLUB_SETTINGS.openHint}`;
  async function open(api: ReturnType<typeof fakeClubApi>) {
    const view = await setup({
      session: fakeSession(true),
      api,
      secrets: memorySecureStorage(),
      random: seededRandom(13),
    });
    await render(view.wrap(<ClubSection now={() => NOW} />));
    await screen.findByRole('header', { name: 'Oak Ridge' });
    return view;
  }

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

  /** The Club details screen for CLUB_ID on a synced phone; `done` is called after a save. */
  async function details(api: ReturnType<typeof fakeClubApi>) {
    const view = await setup({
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
