import { migrate } from '../db/migrate';
import { migrations } from '../db/migrations';
import { loadClubs } from '../club/store';
import { syncClub } from '../club/sync';
import { CLUB_ID, fakeClubApi, memorySecureStorage } from './fakeClubApi';
import { createTestDatabase } from './nodeSqlite';

/** The club sync tests' clock. */
export const NOW = Date.parse('2026-11-26T12:00:00Z');

/** This phone's keystore, a fresh one for each test: read `keystore.secrets` inside a test. */
export function keystoreEachTest() {
  const keystore = { secrets: memorySecureStorage() };
  beforeEach(() => {
    keystore.secrets = memorySecureStorage();
  });
  return keystore;
}

/** A phone's database, migrated (no app pragmas). */
export async function syncDb() {
  const d = createTestDatabase();
  await migrate(d, migrations);
  return d;
}

/** The club's plan, on until then. */
export const UNTIL = '2027-09-01T00:00:00.000Z';
/** The first club's paid-through date on the phone. */
export const featuresUntilOn = async (d: Awaited<ReturnType<typeof syncDb>>) =>
  (await loadClubs(d))[0]!.featuresUntil;
/** The entitlement token the phone keeps for its club. */
export const entitlementTokenOn = async (d: Awaited<ReturnType<typeof syncDb>>) =>
  (await d.getFirstAsync<{ entitlement_token: string | null }>(
    'SELECT entitlement_token FROM groups',
  ))!.entitlement_token;

/** A phone that synced CLUB_ID (on the roster) with its plan on until UNTIL. */
export async function syncedWithPlan() {
  const d = await syncDb();
  const api = fakeClubApi({ onRoster: true, featuresUntil: UNTIL });
  await syncClub(d, api, CLUB_ID, NOW);
  expect(await featuresUntilOn(d)).toBe(Date.parse(UNTIL));
  return { d, api };
}
