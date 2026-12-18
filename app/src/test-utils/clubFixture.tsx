import type { ClubApiClient } from '@huntclub/shared';
import type { ReactNode } from 'react';

import { type ClubServices, ClubStateProvider } from '../club/ClubProvider';
import { signedInUserId } from '../club/signedIn';
import { joinClubFromLink, syncClub } from '../club/sync';
import { migrate } from '../db/migrate';
import { migrations } from '../db/migrations';
import type { SqlDatabase } from '../db/types';
import { ProfileProvider } from '../profile/ProfileProvider';
import { CLUB_ID, memorySecureStorage, PHONE_PROFILE } from './fakeClubApi';
import { clubJoinUrl } from './joinLinks';
import { createMigratedTestDatabase, createTestDatabase } from './nodeSqlite';

/**
 * A migrated in-memory database and a wrapper giving club screens the profile and club
 * state they read (no network, no native modules). With `existing`, the wrapper uses that
 * database instead (the same phone, opened again with other services, e.g. no signal).
 */
export async function clubWrapper(
  services: ClubServices,
  now?: () => number,
  existing?: SqlDatabase,
) {
  const db = existing ?? createTestDatabase();
  if (!existing) await migrate(db, migrations);
  const account = () => signedInUserId(services.session);
  const wrap = (children: ReactNode) => (
    <ProfileProvider db={db} signedInUserId={account}>
      <ClubStateProvider db={db} services={services} {...(now ? { now } : {})}>
        {children}
      </ClubStateProvider>
    </ProfileProvider>
  );
  return { db, wrap };
}

/**
 * clubWrapper for a phone that scanned Oak Ridge's Club QR code (CLUB_ID) as Max at `now()`,
 * its keys in a fresh keystore, signed in or not as `services.session` says.
 */
export async function joinedClubWrapper(
  services: Pick<ClubServices, 'session' | 'api'>,
  now: () => number,
) {
  const view = await clubWrapper({ ...services, secrets: memorySecureStorage() }, now);
  await joinClubFromLink(view.db, memorySecureStorage(), {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now: now(),
  });
  return view;
}

/**
 * A phone that scanned Oak Ridge's Club QR code (CLUB_ID) as Max and synced it through `cloud`
 * (as USER_ID, the club's account on this phone), at `now`.
 */
export async function syncedClubPhone(cloud: ClubApiClient, now: number) {
  const db = await createMigratedTestDatabase();
  await joinClubFromLink(db, memorySecureStorage(), {
    url: clubJoinUrl(),
    profile: PHONE_PROFILE,
    now,
  });
  await syncClub(db, cloud, CLUB_ID, now);
  return db;
}
