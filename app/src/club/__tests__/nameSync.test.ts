// A renamed hunter's name reaching their clubs: queued on the phone, sent with the club sync.
import { ClubApiRequestError } from '@huntclub/shared';

import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { saveProfile } from '../../db/appState';
import { syncedClubPhone } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  OTHER_USER_ID,
  USER_ID,
  fakeClubApi,
  memorySecureStorage,
  PHONE_PROFILE,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { loadQueuedName, queueNameSync, sendQueuedName } from '../nameSync';
import { loadOutbox } from '../outbox';
import { loadRefusedEdits, refusalNotice } from '../refusals';
import { joinClubFromLink } from '../sync';

const NOW = Date.parse('2026-11-27T12:00:00Z');
const JAKE = { displayName: 'Jake Smith', initials: 'JS' };

/** A phone whose hunter joined CLUB_ID and synced it as USER_ID. */
async function memberPhone() {
  const db = await syncedClubPhone(fakeClubApi(), NOW);
  await saveProfile(db, PHONE_PROFILE);
  return db;
}

it('sends the queued name to the club and clears the queue', async () => {
  const db = await memberPhone();
  await queueNameSync(db, JAKE, USER_ID, NOW);
  const api = fakeClubApi();
  expect(await sendQueuedName(db, api, USER_ID)).toEqual({ failed: 0 });
  expect(api.updateMemberProfile).toHaveBeenCalledWith(CLUB_ID, USER_ID, JAKE);
  expect(await loadQueuedName(db)).toBeNull();
});

it('keeps the name queued while offline, then sends it when signal returns', async () => {
  const db = await memberPhone();
  await queueNameSync(db, JAKE, USER_ID, NOW);
  expect(await sendQueuedName(db, fakeClubApi({ offline: true }), USER_ID)).toEqual({ failed: 1 });
  expect(await loadQueuedName(db)).toMatchObject(JAKE);

  const online = fakeClubApi();
  expect(await sendQueuedName(db, online, USER_ID)).toEqual({ failed: 0 });
  expect(online.updateMemberProfile).toHaveBeenCalledWith(CLUB_ID, USER_ID, JAKE);
  expect(await loadQueuedName(db)).toBeNull();
});

it('keeps only the latest of two edits', async () => {
  const db = await memberPhone();
  await queueNameSync(db, { displayName: 'Jake', initials: 'J' }, USER_ID, NOW);
  await queueNameSync(db, JAKE, USER_ID, NOW + 1);
  expect(await loadOutbox(db, ['name'])).toHaveLength(1);
  const api = fakeClubApi();
  await sendQueuedName(db, api, USER_ID);
  expect(api.updateMemberProfile).toHaveBeenCalledTimes(1);
  expect(api.updateMemberProfile).toHaveBeenCalledWith(CLUB_ID, USER_ID, JAKE);
});

const TITLE = 'Name “Jake Smith” not saved';

describe('a club that refuses the name', () => {
  it.each([
    [
      'a membership no longer active',
      new ClubApiRequestError('forbidden', 403),
      'Your club membership is not active.',
    ],
    [
      'a member gone from the roster',
      new ClubApiRequestError('not_found', 404),
      'Your club membership is not active.',
    ],
    [
      'a club that lapsed',
      new ClubApiRequestError('club_inactive', 403),
      'Club features are paused until the club renews.',
    ],
    [
      'a name it will not take',
      new ClubApiRequestError('invalid', 400, 'Too long'),
      "The club service didn't accept the name. Check it and try again.",
    ],
  ])('%s: notes what and why, and never sends it again', async (_kind, error, why) => {
    const db = await memberPhone();
    await queueNameSync(db, JAKE, USER_ID, NOW);
    const api = fakeClubApi();
    api.updateMemberProfile.mockRejectedValueOnce(error);
    expect(await sendQueuedName(db, api, USER_ID, NOW + 5)).toEqual({ failed: 0 });
    expect(await loadQueuedName(db)).toBeNull();

    const [refusal, ...more] = await loadRefusedEdits(db);
    expect(more).toEqual([]);
    expect(refusal).toMatchObject({
      key: `name:${CLUB_ID}`,
      clubId: CLUB_ID,
      kind: 'name',
      name: JAKE.displayName,
      code: error.code,
      refusedAt: NOW + 5,
    });
    // The name stays on this phone, so the note says only what and why.
    expect(refusalNotice(refusal!)).toEqual({ title: TITLE, body: why });

    expect(await sendQueuedName(db, api, USER_ID, NOW + 6)).toEqual({ failed: 0 });
    expect(api.updateMemberProfile).toHaveBeenCalledTimes(1);
  });
});

describe('a club that refuses the name', () => {
  it('keeps the name queued with no note on no signal or a server hiccup', async () => {
    const db = await memberPhone();
    await queueNameSync(db, JAKE, USER_ID, NOW);
    const api = fakeClubApi();
    api.updateMemberProfile.mockRejectedValueOnce(new ClubApiRequestError('internal', 500));
    expect(await sendQueuedName(db, api, USER_ID, NOW)).toEqual({ failed: 1 });
    expect(await loadQueuedName(db)).toMatchObject(JAKE);
    expect(await loadRefusedEdits(db)).toEqual([]);
  });

  it('keeps one note per club, the latest name, until the club takes a later one', async () => {
    const db = await memberPhone();
    const refusing = fakeClubApi();
    refusing.updateMemberProfile.mockRejectedValue(new ClubApiRequestError('club_inactive', 403));
    await queueNameSync(db, { displayName: 'Jake', initials: 'J' }, USER_ID, NOW);
    await sendQueuedName(db, refusing, USER_ID, NOW);
    await queueNameSync(db, JAKE, USER_ID, NOW + 1);
    await sendQueuedName(db, refusing, USER_ID, NOW + 1);
    expect((await loadRefusedEdits(db)).map(refusalNotice)).toEqual([
      { title: TITLE, body: 'Club features are paused until the club renews.' },
    ]);

    await queueNameSync(db, JAKE, USER_ID, NOW + 2);
    await sendQueuedName(db, fakeClubApi(), USER_ID, NOW + 2);
    expect(await loadRefusedEdits(db)).toEqual([]);
  });
});

it('calls no club another account synced', async () => {
  const db = await memberPhone();
  // Another account signed in on this phone: CLUB_ID is hidden from it, so it is never asked.
  await queueNameSync(db, JAKE, USER_ID, NOW + 1);
  const other = fakeClubApi();
  await sendQueuedName(db, other, OTHER_USER_ID);
  expect(other.updateMemberProfile).not.toHaveBeenCalled();
});

it('never sends a name another account queued: it waits for that account to sign in again', async () => {
  const db = await memberPhone();
  // Signed out, then another account renamed on this phone; this account signs back in.
  await queueNameSync(db, JAKE, OTHER_USER_ID, NOW);
  const api = fakeClubApi();
  expect(await sendQueuedName(db, api, USER_ID)).toEqual({ failed: 0 });
  expect(api.updateMemberProfile).not.toHaveBeenCalled();
  expect(await loadQueuedName(db)).toMatchObject(JAKE);
});

it('waits for an invite still to be redeemed before clearing the queue', async () => {
  const db = createTestDatabase();
  await migrate(db, migrations);
  await joinClubFromLink(db, memorySecureStorage(), {
    url: clubJoinUrl(),
    profile: JAKE,
    now: NOW,
  });
  await queueNameSync(db, JAKE, USER_ID, NOW);
  const api = fakeClubApi();
  expect(await sendQueuedName(db, api, USER_ID)).toEqual({ failed: 0 });
  expect(api.updateMemberProfile).not.toHaveBeenCalled();
  expect(await loadQueuedName(db)).toMatchObject(JAKE);
});
