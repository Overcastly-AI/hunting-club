// The club sync as ClubProvider runs it: one at a time (a queued create is never sent twice at
// once), a download never lands over an edit sent after it started, and an edit still waiting
// stays on the map even when the sync fails.
import { ClubApiRequestError, type ClubApiClient } from '@huntclub/shared';
import { act, render, waitFor } from '@testing-library/react-native';

import { clearErrorLog, readErrorLog } from '../../crash/errorLog';
import { clubWrapper, syncedClubPhone } from '../../test-utils/clubFixture';
import { fakeMapPackFiles } from '../../test-utils/fakeMapPackFiles';
import {
  CLUB_ID,
  FIELD_BLIND,
  INVITE_TOKEN,
  fakeClubApi,
  fakeSession,
  mapPack,
  memorySecureStorage,
  OTHER_USER_ID,
  stand,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import type { SecureStorage } from '../../storage/secure';
import { type ClubServices, type ClubState, useClub, useClubMapPacks } from '../ClubProvider';
import type { LocalClubMapPack } from '../mapPacks';
import { queueStand } from '../edits';
import { loadOutbox } from '../outbox';
import { loadClubPlan } from '../store';
import { joinClubFromLink, syncClub } from '../sync';

jest.mock('expo-sqlite', () => ({ useSQLiteContext: jest.fn() }));

const NOW = Date.parse('2026-12-02T12:00:00Z');
const NEW_ID = '00000000-0000-4000-8000-00000000beef';
const CREEK = stand(1, 'Creek Stand');

/** A club admin's phone that synced the club, with ClubProvider on `api` (and `services`). */
async function adminPhone(
  api: ReturnType<typeof fakeClubApi>,
  services: Partial<Pick<ClubServices, 'secrets' | 'mapPacks'>> = {},
) {
  const { db, wrap } = await clubWrapper(
    { session: fakeSession(true), api, secrets: memorySecureStorage(), ...services },
    () => NOW,
  );
  const me = { displayName: 'Max', initials: 'MX' };
  await joinClubFromLink(db, memorySecureStorage(), { url: clubJoinUrl(), profile: me, now: NOW });
  await syncClub(db, fakeClubApi({ admin: true }), CLUB_ID, NOW);
  let club: ClubState | null = null;
  let packs: readonly LocalClubMapPack[] = [];
  function Probe() {
    club = useClub();
    packs = useClubMapPacks();
    return null;
  }
  const mount = async () => {
    await render(wrap(<Probe />));
    await waitFor(() => expect(club).not.toBeNull());
  };
  return { db, mount, club: () => club!, packs: () => packs };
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

it('still syncs, and logs it, when the first read of the clubs fails (a keystore hiccup)', async () => {
  clearErrorLog();
  const api = fakeClubApi({ admin: true, onRoster: true });
  const session = fakeSession(true);
  const user = session.user.bind(session);
  session.user = jest
    .fn<ReturnType<typeof session.user>, []>()
    .mockRejectedValueOnce(new Error('keystore not ready'))
    .mockImplementation(user);
  const { wrap } = await clubWrapper({ session, api, secrets: memorySecureStorage() }, () => NOW);
  await render(wrap(null));
  await waitFor(() => expect(api.listMyClubs).toHaveBeenCalled());
  expect(readErrorLog()).toEqual([expect.objectContaining({ name: 'Error' })]);
});

it("never sends another account's waiting edit with this account's token", async () => {
  // The admin made a stand offline, signed out, and another account signed in on this phone.
  const db = await syncedClubPhone(fakeClubApi({ admin: true }), NOW);
  await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, () => NEW_ID);
  const api = fakeClubApi({ admin: true, onRoster: true });
  const session = fakeSession(true, OTHER_USER_ID);
  const { wrap } = await clubWrapper(
    { session, api, secrets: memorySecureStorage() },
    () => NOW,
    db,
  );
  await render(wrap(null));
  await waitFor(() => expect(api.listMyClubs).toHaveBeenCalled());
  await settle();
  expect(api.createStand).not.toHaveBeenCalled();
  expect(await loadOutbox(db, ['stand'])).toHaveLength(1);
});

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
  const phone = await adminPhone(api, { secrets: failing });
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

const never = () => new Promise<never>(() => undefined);

describe('never waiting on weak signal', () => {
  it('saves an edit at once, while the club does not answer; it stays queued', async () => {
    const api = fakeClubApi({ admin: true, onRoster: true });
    const phone = await adminPhone(api);
    await phone.mount();
    await settle();
    api.createStand.mockImplementation(never);
    await act(async () => {
      await phone.club().saveStand(CLUB_ID, { fields: FIELD_BLIND });
    });
    // Done: on the map and queued, though the create is still on its way.
    expect((await loadClubPlan(phone.db, CLUB_ID)).stands).toContainEqual(
      expect.objectContaining({ name: FIELD_BLIND.name, synced: false }),
    );
    expect(await loadOutbox(phone.db, ['stand'])).toHaveLength(1);
    await waitFor(() => expect(api.createStand).toHaveBeenCalled());
  });

  it('joins at once, while the club does not answer', async () => {
    const api = fakeClubApi({ onRoster: true });
    const phone = await adminPhone(api);
    await phone.mount();
    await settle();
    api.listMyClubs.mockImplementation(never);
    const other = '00000000-0000-4000-8000-00000000c1ac';
    let joined: string | undefined;
    await act(async () => {
      joined = await phone.club().join(clubJoinUrl(other, INVITE_TOKEN), {
        displayName: 'Max',
        initials: 'MX',
      });
    });
    expect(joined).toBe(other);
  });
});

describe('never waiting on weak signal', () => {
  it('finishes the sync before the map packs download; they show once downloaded', async () => {
    const api = fakeClubApi({ onRoster: true, mapPacks: () => [mapPack('p1')] });
    const slow = gate();
    const { files } = fakeMapPackFiles({ before: () => slow.opened });
    const phone = await adminPhone(api, { mapPacks: { files, env: 'dev' } });
    await phone.mount();
    await act(async () => {
      await phone.club().sync();
    });
    // The sync is done; the large file is still on its way.
    expect(files.download).toHaveBeenCalled();
    expect(phone.packs()).toEqual([]);
    slow.open();
    await waitFor(() => expect(phone.packs()).toHaveLength(1));
  });
});

describe('an edit the club map moved under (map_changed)', () => {
  const moved = () =>
    new ClubApiRequestError('map_changed', 409, 'the club map changed meanwhile; try again');

  it('sends it again after the download, laid on top, in the same sync', async () => {
    const api = fakeClubApi({ admin: true, onRoster: true });
    const phone = await adminPhone(api);
    await phone.mount();
    await settle();
    await queueStand(phone.db, CLUB_ID, { fields: FIELD_BLIND }, NOW, () => NEW_ID);
    api.createStand.mockRejectedValueOnce(moved());
    const downloads = api.listStands.mock.calls.length;
    await act(async () => {
      expect(await phone.club().sync()).toEqual({ failed: 0 });
    });
    expect(api.createStand).toHaveBeenCalledTimes(2);
    // The second send came after this sync's download.
    expect(api.listStands.mock.invocationCallOrder[downloads]!).toBeLessThan(
      api.createStand.mock.invocationCallOrder[1]!,
    );
    expect(await loadOutbox(phone.db, ['stand'])).toEqual([]);
    expect(phone.club().refusedEdits).toEqual([]);
    expect((await loadClubPlan(phone.db, CLUB_ID)).stands).toContainEqual(
      expect.objectContaining({ id: NEW_ID, name: FIELD_BLIND.name }),
    );
  });

  it('keeps it queued and on the map if the club map moves again: once per sync, no note', async () => {
    const api = fakeClubApi({ admin: true, onRoster: true });
    const phone = await adminPhone(api);
    await phone.mount();
    await settle();
    await queueStand(phone.db, CLUB_ID, { fields: FIELD_BLIND }, NOW, () => NEW_ID);
    api.createStand.mockRejectedValue(moved());
    await act(async () => {
      expect((await phone.club().sync()).failed).toBeGreaterThan(0);
    });
    expect(api.createStand).toHaveBeenCalledTimes(2);
    expect(await loadOutbox(phone.db, ['stand'])).toHaveLength(1);
    expect(phone.club().refusedEdits).toEqual([]);
    expect((await loadClubPlan(phone.db, CLUB_ID)).stands).toContainEqual(
      expect.objectContaining({ id: NEW_ID, synced: false }),
    );
  });
});
