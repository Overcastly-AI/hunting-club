import { seededRandom } from '@huntclub/mesh/testing';
import { render, screen } from '@testing-library/react-native';

import type { ClubServices } from '../club/ClubProvider';
import { ClubSection } from '../club/ClubSection';
import { clubWrapper, joinedClubWrapper } from './clubFixture';
import { type fakeClubApi, fakeSession, memorySecureStorage } from './fakeClubApi';

/** The club screens' clock. */
export const NOW = Date.parse('2026-11-26T12:00:00Z');

/** A club plan still on at NOW. */
export const PAID = '2027-02-01T00:00:00.000Z';

/** clubWrapper on the club screens' clock. */
export const clubScreen = (services: ClubServices) => clubWrapper(services, () => NOW);

/** A phone that joined Oak Ridge as Max (joinedClubWrapper) over these services. */
export const joinedClubScreen = (services: Pick<ClubServices, 'session' | 'api'>) =>
  joinedClubWrapper(services, () => NOW);

/**
 * The Club tab, signed in over `api`, once Oak Ridge's header shows; `seed` makes the phone's
 * random keys and `secrets` is its keystore (a fresh one by default).
 */
export async function openClubSection(
  api: ReturnType<typeof fakeClubApi>,
  { secrets = memorySecureStorage(), seed = 11 } = {},
) {
  const view = await clubScreen({
    session: fakeSession(true),
    api,
    secrets,
    random: seededRandom(seed),
  });
  await render(view.wrap(<ClubSection now={() => NOW} />));
  await screen.findByRole('header', { name: 'Oak Ridge' });
  return view;
}
