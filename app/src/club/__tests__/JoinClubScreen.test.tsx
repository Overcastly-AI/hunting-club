// Joining a club from its Club QR code: the join screen and the Club tab after it.
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { saveProfile } from '../../db/appState';
import { fakeClubApi, fakeSession, memorySecureStorage } from '../../test-utils/fakeClubApi';
import { joinedClubScreen, NOW, clubScreen } from '../../test-utils/clubScreens';
import { clubJoinUrl, partyJoinUrl } from '../../test-utils/joinLinks';
import { router } from 'expo-router';

import { ClubSection } from '../ClubSection';
import { JoinClubScreen } from '../JoinClubScreen';
import { nameCopy } from '../../profile/copy';
import { clubCopy } from '../copy';
import { SIGN_IN_ROUTE } from '../routes';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

/** Renders the join screen for the Club QR code with the name typed in. */
async function typeNameOnJoin(wrap: (node: React.ReactElement) => React.ReactElement) {
  await render(wrap(<JoinClubScreen url={clubJoinUrl()} onDone={jest.fn()} />));
  await fireEvent.changeText(screen.getByLabelText(nameCopy.nameLabel), 'Max');
  await fireEvent.changeText(screen.getByLabelText(nameCopy.initialsLabel), 'mx');
}

describe('a second phone joining (owner bug 2026-12-05: no error text, could not join)', () => {
  it('says on the Club tab why the club refused the invite and what to do, not "could not reach"', async () => {
    const { wrap } = await joinedClubScreen({
      session: fakeSession(true),
      api: fakeClubApi({ redeemRefusal: 'club_inactive' }),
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
    const { wrap } = await joinedClubScreen({
      session: fakeSession(true),
      api: fakeClubApi({ offline: true }),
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
});

describe('a second phone joining (owner bug 2026-12-05: no error text, could not join)', () => {
  it('signed in, the join screen says at once why the club refused the code', async () => {
    const { wrap } = await clubScreen({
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
    const { wrap } = await clubScreen({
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
    const { wrap } = await clubScreen({ session: fakeSession(false), api: fakeClubApi(), secrets });
    await typeNameOnJoin(wrap);
    await fireEvent.press(await screen.findByRole('button', { name: clubCopy.join.join }));
    expect(await screen.findByText(clubCopy.join.saveFailed)).toBeTruthy();
    expect(screen.queryByText(clubCopy.join.joined)).toBeNull();
  });
});

it('joins from a Club QR code with a name and initials', async () => {
  const api = fakeClubApi();
  const { db, wrap } = await clubScreen({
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
  const { db, wrap } = await clubScreen({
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
  const { wrap } = await clubScreen({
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
