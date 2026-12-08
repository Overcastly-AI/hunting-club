// The club sync as ClubProvider runs it: one at a time (a queued create is never sent twice at
// once), a download never lands over an edit sent after it started, and an edit still waiting
// stays on the map even when the sync fails.
import { type ClubApiClient } from '@huntclub/shared';
import { act, render, waitFor } from '@testing-library/react-native';

import { clubWrapper } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  FIELD_BLIND,
  clubJoinUrl,
  fakeClubApi,
  fakeSession,
  memorySecureStorage,
  stand,
} from '../../test-utils/fakeClubApi';
import type { SecureStorage } from '../../storage/secure';
import { type ClubState, useClub } from '../ClubProvider';
import { queueStand } from '../edits';
import { loadOutbox } from '../outbox';
import { loadClubPlan } from '../store';
import { joinClubFromLink, syncClub } from '../sync';

jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const NOW = Date.parse('2026-12-02T12:00:00Z');
const NEW_ID = '00000000-0000-4000-8000-00000000beef';
const CREEK = stand(1, 'Creek Stand');

/** A club admin's phone that synced the club, with ClubProvider on `api` (and `secrets`). */
async function adminPhone(api: ReturnType<typeof fakeClubApi>, secrets?: SecureStorage) {
  const { db, wrap } = await clubWrapper(
    { session: fakeSession(true), api, secrets: secrets ?? memorySecureStorage() },
    () => NOW,
  );
  const me = { displayName: 'Max', initials: 'MX' };
  await joinClubFromLink(db, memorySecureStorage(), clubJoinUrl(), me, NOW);
  await syncClub(db, fakeClubApi({ admin: true }), CLUB_ID, NOW);
  let club: ClubState | null = null;
  function Probe() {
    club = useClub();
    return null;
  }
  const mount = async () => {
    await render(wrap(<Probe />));
    await waitFor(() => expect(club).not.toBeNull());
  };
  return { db, mount, club: () => club! };
}

/** A promise the test resolves by hand. */
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

const settle = () => act(async () => new Promise((resolve) => setTimeout(resolve, 0)));

it('sends a queued create once when syncs are asked for at once', async () => {
  const api = fakeClubApi({ admin: true, onRoster: true });
  const phone = await adminPhone(api);
  await phone.mount(); // syncs once on start
  await settle();
  await queueStand(phone.db, CLUB_ID, { fields: FIELD_BLIND }, NOW, () => NEW_ID);
  await act(async () => {
    await Promise.all([phone.club().sync(), phone.club().sync(), phone.club().sync()]);
  });
  expect(api.createStand).toHaveBeenCalledTimes(1);
  expect(await loadOutbox(phone.db, ['stand'])).toEqual([]);
  expect((await loadClubPlan(phone.db, CLUB_ID)).stands).toContainEqual(
    expect.objectContaining({ id: NEW_ID, synced: true }),
  );
});

it('never lets a download that started first land over an edit sent after it', async () => {
  const api = fakeClubApi({ admin: true, onRoster: true });
  // The start-up sync's download hangs on weak signal, with the stand where it was.
  const slow = gate();
  const list = api.listStands.getMockImplementation()!;
  api.listStands.mockImplementationOnce(async () => {
    // As the club had them when asked (the answer is on its way, not read again).
    const stands = (await list()).map((s) => ({ ...s }));
    await slow.opened;
    return stands;
  });
  const phone = await adminPhone(api);
  await phone.mount();
  await waitFor(() => expect(api.listStands).toHaveBeenCalled());
  // Meanwhile the admin moves the stand.
  const moved = { ...FIELD_BLIND, name: CREEK.name };
  let saved: Promise<unknown> = Promise.resolve();
  await act(async () => {
    saved = phone.club().saveStand(CLUB_ID, { standId: CREEK.id, fields: moved });
  });
  await settle();
  slow.open();
  await act(async () => {
    await saved;
  });
  await settle();
  expect(api.updateStand).toHaveBeenCalledTimes(1);
  expect((await loadClubPlan(phone.db, CLUB_ID)).stands).toContainEqual(
    expect.objectContaining({ id: CREEK.id, lat: moved.lat, lon: moved.lon }),
  );
  expect(await loadOutbox(phone.db, ['stand'])).toEqual([]);
});

it('keeps an edit still waiting on the map when the sync fails after the download', async () => {
  const api = fakeClubApi({ admin: true, onRoster: true });
  // The stand's create gets no answer, but the downloads do: the club comes down without it.
  api.createStand.mockRejectedValue(new Error('timed out'));
  // Then saving the admin's radio key fails, so the sync of every club throws.
  const secrets = memorySecureStorage();
  const failing: SecureStorage = { ...secrets, set: jest.fn().mockRejectedValue(new Error('io')) };
  const phone = await adminPhone(api, failing);
  await queueStand(phone.db, CLUB_ID, { fields: FIELD_BLIND }, NOW, () => NEW_ID);
  await phone.mount();
  await act(async () => {
    await expect(phone.club().sync()).rejects.toThrow('io');
  });
  expect(api.listStands).toHaveBeenCalled();
  expect((await loadClubPlan(phone.db, CLUB_ID)).stands).toContainEqual(
    expect.objectContaining({ id: NEW_ID, name: FIELD_BLIND.name, synced: false }),
  );
  expect((api as ClubApiClient).createStand).toHaveBeenCalled();
});
