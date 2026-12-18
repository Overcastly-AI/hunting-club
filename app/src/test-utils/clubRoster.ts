/** A club phone with a long roster, synced while signed in, for the Club tab's signpost tests. */
import { Linking } from 'react-native';

import { joinClubFromLink, syncClub } from '../club/sync';
import { clubWrapper } from './clubFixture';
import {
  CLUB_ID,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  PHONE_PROFILE,
  rosterMember,
} from './fakeClubApi';
import type { FakeClubOptions } from './fakeClubOptions';
import { clubJoinUrl } from './joinLinks';

/** The signpost tests' clock. */
export const NOW = Date.parse('2026-12-05T12:00:00Z');

/** The rest of a long roster: enough hunters that Members offers its search field. */
export const OTHERS = [
  rosterMember(1, 'Dale Burke', 'DB', 'admin'),
  rosterMember(2, 'Ruth King', 'RK'),
  rosterMember(3, 'Sam Lowe', 'SL', 'guest'),
  rosterMember(4, 'Ann Price', 'AP'),
  rosterMember(5, 'Bo Grant', 'BG'),
  rosterMember(6, 'Cy Hall', 'CH'),
  rosterMember(7, 'Di Moss', 'DM'),
];

/** A phone that joined the club from its Club QR code, then synced while signed in. */
export async function syncedClub(
  options: Pick<FakeClubOptions, 'admin' | 'others' | 'featuresUntil' | 'planStatus'> = {},
) {
  const online = fakeClubApi({ featuresUntil: '2027-09-01T00:00:00.000Z', ...options });
  const setup = await clubWrapper(
    { session: fakeSession(true), api: online, secrets: memorySecureStorage() },
    () => NOW,
  );
  await joinClubFromLink(setup.db, memorySecureStorage(), {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now: NOW,
  });
  await syncClub(setup.db, online, CLUB_ID, NOW);
  return { ...setup, online };
}

/** The same phone with no signal: the provider's sync on open reaches nothing. */
export async function offlineWrap(db: Awaited<ReturnType<typeof syncedClub>>['db']) {
  const offline = fakeClubApi({ offline: true });
  const { wrap } = await clubWrapper(
    { session: fakeSession(true), api: offline, secrets: memorySecureStorage() },
    () => NOW,
    db,
  );
  return { offline, wrap };
}

/** The hooks every club signpost test file runs: the browser opens nothing. */
export function clubSignpostHooks() {
  beforeEach(() => {
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  });
  afterEach(() => jest.restoreAllMocks());
}
