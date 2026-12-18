// The Club tab's signposts (UX journeys 2026-12-05, WP5): Invite hunters and Web admin for a
// signed-in club admin (opening the club admin in the browser), Members for everyone (the roster
// synced to the phone, searchable, offline), and the Join screen naming its club. On an in-memory
// database and the fake club API (no network, no native modules).
import {
  ADMIN_PATH,
  ENTITLED_SUBSCRIPTION_STATUSES,
  isEntitledStatus,
  SUBSCRIPTION_STATUSES,
  WEB_DOMAINS,
} from '@huntclub/shared';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';

import { hitHeight } from '../../test-utils/a11yAudit';
import { clubWrapper } from '../../test-utils/clubFixture';
import {
  clubSignpostHooks,
  NOW,
  offlineWrap,
  OTHERS,
  syncedClub,
} from '../../test-utils/clubRoster';
import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  INVITE_TOKEN,
  memorySecureStorage,
  PHONE_PROFILE,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { ClubSection } from '../ClubSection';
import { clubCopy } from '../copy';
import { JoinClubScreen } from '../JoinClubScreen';
import { boardCopy } from '../../board/copy';
import { sizes } from '../../theme';
import { BOARD_ROUTE, MEMBERS_ROUTE } from '../routes';
import { loadClubs } from '../store';
import { joinClubFromLink } from '../sync';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const copy = clubCopy.section;

clubSignpostHooks();

describe('Club tab rows', () => {
  it('a signed-in admin sees Members, Invite hunters and Web admin', async () => {
    const { wrap } = await syncedClub({ admin: true });
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(copy.memberCount(1))).toBeTruthy();
    expect(screen.getByRole('button', { name: `${copy.invite}. ${copy.inviteHint}` })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: `${copy.webAdmin}. ${copy.webAdminHint}` }),
    ).toBeTruthy();
  });

  it('a member sees Members but neither admin row', async () => {
    const { wrap } = await syncedClub({ others: OTHERS });
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(copy.memberCount(OTHERS.length + 1))).toBeTruthy();
    expect(screen.queryByText(copy.invite)).toBeNull();
    expect(screen.queryByText(copy.webAdmin)).toBeNull();
  });

  it('a club not synced yet has no Members row and no admin rows', async () => {
    const { db, wrap } = await clubWrapper(
      { session: fakeSession(false), api: fakeClubApi(), secrets: memorySecureStorage() },
      () => NOW,
    );
    await joinClubFromLink(db, memorySecureStorage(), {
      url: clubJoinUrl(),
      profile: PHONE_PROFILE,
      now: NOW,
    });
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(copy.pending)).toBeTruthy();
    expect(screen.queryByText(copy.members)).toBeNull();
    expect(screen.queryByText(copy.invite)).toBeNull();
  });

  it("Invite hunters opens the web admin's Roster, Web admin its home, in the browser", async () => {
    const { wrap } = await syncedClub({ admin: true });
    await render(wrap(<ClubSection now={() => NOW} />));
    // Tagged as the app's links (src=app), so a Checkout started there says where it came from.
    const home = `https://${WEB_DOMAINS.dev}${ADMIN_PATH}?src=app`;
    await fireEvent.press(await screen.findByText(copy.invite));
    expect(Linking.openURL).toHaveBeenLastCalledWith(`${home}#/roster`);
    await fireEvent.press(screen.getByText(copy.webAdmin));
    expect(Linking.openURL).toHaveBeenLastCalledWith(home);
  });
});

describe('Club tab rows', () => {
  it('Members opens the club roster', async () => {
    const { wrap } = await syncedClub();
    await render(wrap(<ClubSection now={() => NOW} />));
    await fireEvent.press(await screen.findByText(copy.members));
    expect(router.push).toHaveBeenCalledWith({
      pathname: MEMBERS_ROUTE,
      params: { clubId: CLUB_ID },
    });
  });
});

/** The club's plan ran out before NOW: club features are paused. */
const LAPSED = '2026-11-01T00:00:00.000Z';
const boardRow = () =>
  screen.queryByRole('button', { name: `${boardCopy.title}. ${boardCopy.entryHint}` });
const lockedLabel = (detail: string) => `${boardCopy.title}, ${boardCopy.locked}. ${detail}`;
/** Words of a purchase or checkout: never in the app (payments stay on the web). */
const PURCHASE_WORDS = /buy|checkout|check out|subscribe|upgrade|purchase|start (a |your )?trial/i;

/** A locked board row: one element, not a button, a tap target tall, and no way to pay. */
function expectLocked(detail: string) {
  const row = screen.getByLabelText(lockedLabel(detail));
  expect(hitHeight(row)).toBeGreaterThanOrEqual(sizes.minTapTarget);
  expect(boardRow()).toBeNull();
  expect(screen.queryByRole('button', { name: new RegExp(boardCopy.title) })).toBeNull();
  expect(screen.queryByText(PURCHASE_WORDS)).toBeNull();
  expect(screen.queryByRole('link')).toBeNull();
}

describe('Clubhouse board row, plan on', () => {
  // Each plan state the club API signs as on (SPEC "Clubs and subscriptions"): a comp plan is
  // one of these too, as the phone only ever sees the signed entitlement.
  it.each(ENTITLED_SUBSCRIPTION_STATUSES)(
    'plan %s: open for a member and an admin, one tap to Board mode',
    async (planStatus) => {
      for (const admin of [false, true]) {
        jest.mocked(router.push).mockClear();
        const { wrap } = await syncedClub({ admin, planStatus });
        const { unmount } = await render(wrap(<ClubSection now={() => NOW} />));
        await screen.findByText(copy.memberCount(1));
        const row = boardRow()!;
        expect(hitHeight(row)).toBeGreaterThanOrEqual(sizes.minTapTarget);
        await fireEvent.press(row);
        expect(router.push).toHaveBeenCalledTimes(1);
        expect(router.push).toHaveBeenCalledWith(BOARD_ROUTE);
        await unmount();
      }
    },
  );

  it('opens for a member offline too: the plan is the signed one cached at the last sync', async () => {
    const { db } = await syncedClub();
    const { offline, wrap } = await offlineWrap(db);
    await render(wrap(<ClubSection now={() => NOW} />));
    await waitFor(() => expect(offline.listMyClubs).toHaveBeenCalled());
    await fireEvent.press(boardRow()!);
    expect(router.push).toHaveBeenCalledWith(BOARD_ROUTE);
  });
});

describe('Clubhouse board row, locked', () => {
  // Every status the club API does not sign as on, and an entitled plan past its grace: paused.
  const lapsed = SUBSCRIPTION_STATUSES.filter((status) => !isEntitledStatus(status));
  it.each([
    ...lapsed.map((planStatus) => ({ planStatus, featuresUntil: '2027-09-01T00:00:00.000Z' })),
    { planStatus: 'active' as const, featuresUntil: LAPSED },
  ])(
    'plan $planStatus until $featuresUntil: locked as paused, for admin and member',
    async (plan) => {
      for (const admin of [true, false]) {
        const { wrap } = await syncedClub({ admin, ...plan });
        const { unmount } = await render(wrap(<ClubSection now={() => NOW} />));
        expect(await screen.findByText(copy.featuresClosed)).toBeTruthy();
        expectLocked(boardCopy.lockedPaused);
        await unmount();
      }
    },
  );

  it('a free hunter (no club) sees it locked as a club plan feature, with no way to pay', async () => {
    const { wrap } = await clubWrapper(
      { session: fakeSession(false), api: fakeClubApi(), secrets: memorySecureStorage() },
      () => NOW,
    );
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(copy.none)).toBeTruthy();
    expectLocked(boardCopy.lockedClubPlan);
  });

  it('a club joined on the radio, not signed in yet, shows it locked as a club plan feature', async () => {
    const { db, wrap } = await clubWrapper(
      { session: fakeSession(false), api: fakeClubApi(), secrets: memorySecureStorage() },
      () => NOW,
    );
    await joinClubFromLink(db, memorySecureStorage(), {
      url: clubJoinUrl(),
      profile: PHONE_PROFILE,
      now: NOW,
    });
    await render(wrap(<ClubSection now={() => NOW} />));
    expect(await screen.findByText(copy.pending)).toBeTruthy();
    expectLocked(boardCopy.lockedClubPlan);
  });
});

describe('Join screen', () => {
  const services = () => ({
    session: fakeSession(false),
    api: fakeClubApi(),
    secrets: memorySecureStorage(),
  });

  it('names the club the Club QR code is for, and the Club tab shows it before any sync', async () => {
    const { db, wrap } = await clubWrapper(services(), () => NOW);
    const url = clubJoinUrl(CLUB_ID, INVITE_TOKEN, 'Oak Ridge Hunt Club');
    await render(wrap(<JoinClubScreen url={url} onDone={jest.fn()} />));
    expect(
      await screen.findByRole('header', { name: clubCopy.join.titleFor('Oak Ridge Hunt Club') }),
    ).toBeTruthy();
    await joinClubFromLink(db, memorySecureStorage(), { url, profile: PHONE_PROFILE, now: NOW });
    expect((await loadClubs(db)).map((c) => c.name)).toEqual(['Oak Ridge Hunt Club']);
  });

  it('a Club QR code with no club name keeps the plain title', async () => {
    const { wrap } = await clubWrapper(services(), () => NOW);
    await render(wrap(<JoinClubScreen url={clubJoinUrl()} onDone={jest.fn()} />));
    expect(await screen.findByRole('header', { name: clubCopy.join.title })).toBeTruthy();
  });
});
