import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { loadQueuedName } from '../../club/nameSync';
import { loadOutboxEntry } from '../../club/outbox';
import { loadProfile } from '../../db/appState';
import type { SqlDatabase } from '../../db/types';
import { USER_ID } from '../../test-utils/fakeClubApi';
import { createMigratedTestDatabase } from '../../test-utils/nodeSqlite';
import { ProfileProvider, useProfile, type ProfileContextValue } from '../ProfileProvider';

const JAKE = { displayName: 'Jake Smith', initials: 'JS' };

/** ProfileProvider on `db` (signed in as `userId`, if given), showing the saved name. */
async function renderProfile(db: SqlDatabase, userId?: string) {
  let context: ProfileContextValue | undefined;
  function Probe() {
    context = useProfile();
    return (
      <Text>
        {context.profile === undefined ? 'loading' : (context.profile?.displayName ?? 'none')}
      </Text>
    );
  }
  const signedIn = userId === undefined ? {} : { signedInUserId: () => Promise.resolve(userId) };
  await render(
    <ProfileProvider db={db} {...signedIn}>
      <Probe />
    </ProfileProvider>,
  );
  return () => context!;
}

describe('ProfileProvider', () => {
  it('loads the saved profile and shares a saved change with every screen', async () => {
    const db = await createMigratedTestDatabase();
    const context = await renderProfile(db);
    expect(await screen.findByText('none')).toBeTruthy();

    await act(() => context().save(JAKE));
    expect(screen.getByText('Jake Smith')).toBeTruthy();
    expect(await loadProfile(db)).toEqual(JAKE);
  });

  it('shows no name, never loading for good, when the saved profile cannot be read', async () => {
    const db = await createMigratedTestDatabase();
    const broken: SqlDatabase = {
      ...db,
      getFirstAsync: () => Promise.reject(new Error('disk I/O error')),
    };
    await renderProfile(broken);
    expect(await screen.findByText('none')).toBeTruthy();
  });

  it('keeps a free hunter’s new name on the phone: nothing queued for a club', async () => {
    const db = await createMigratedTestDatabase();
    const context = await renderProfile(db);
    await screen.findByText('none');
    await act(() => context().save(JAKE));
    expect(await loadQueuedName(db)).toBeNull();
  });

  it('queues a signed-in member’s new name for their clubs, as that account’s', async () => {
    const db = await createMigratedTestDatabase();
    const context = await renderProfile(db, USER_ID);
    await screen.findByText('none');
    await act(() => context().save(JAKE));
    expect(await loadQueuedName(db)).toMatchObject(JAKE);
    expect(await loadOutboxEntry(db, 'name')).toMatchObject({ ownerUserId: USER_ID });
  });
});
