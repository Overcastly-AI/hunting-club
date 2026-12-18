// The club outbox belongs to the account that queued each change (the audit of 2026-12-14): another
// account signed in on this phone never sends it with its own token, and it waits for its own
// account. A club this account left or deleted takes its waiting changes and notes with it.
import { ClubApiRequestError } from '@huntclub/shared';

import { migrate } from '../../db/migrate';
import { migrations } from '../../db/migrations';
import { syncedClubPhone } from '../../test-utils/clubFixture';
import {
  CLUB_ID,
  FIELD_BLIND,
  OTHER_USER_ID,
  USER_ID,
  fakeClubApi,
  memorySecureStorage,
} from '../../test-utils/fakeClubApi';
import { clubJoinUrl } from '../../test-utils/joinLinks';
import { createTestDatabase } from '../../test-utils/nodeSqlite';
import { queueStand, reapplyQueuedEdits, sendQueuedEdits } from '../edits';
import { loadOutbox } from '../outbox';
import { OUTBOX_KINDS } from '../outboxKinds';
import { loadRefusedEdits, recordRefusal } from '../refusals';
import { loadClubPlan, markClubLeft } from '../store';
import { joinClubFromLink, syncClub } from '../sync';

const NOW = Date.parse('2026-12-14T12:00:00Z');
const NEW_ID = '00000000-0000-4000-8000-00000000beef';
const OTHER_CLUB = '00000000-0000-4000-8000-00000000c2ab';
const REFUSED = new ClubApiRequestError('forbidden', 403);

/** An admin's phone (USER_ID) with a new stand waiting for the club. */
async function standWaiting() {
  const db = await syncedClubPhone(fakeClubApi({ admin: true }), NOW);
  await queueStand(db, CLUB_ID, { fields: FIELD_BLIND }, NOW, () => NEW_ID);
  return db;
}

const standIds = async (db: Awaited<ReturnType<typeof standWaiting>>) =>
  (await loadClubPlan(db, CLUB_ID)).stands.map((s) => s.id);

describe('a map edit waits for the account that made it', () => {
  it('is never sent, nor laid over the download, while another account is signed in', async () => {
    const db = await standWaiting();
    const api = fakeClubApi({ admin: true, onRoster: true });
    expect(await sendQueuedEdits(db, api, OTHER_USER_ID, NOW)).toMatchObject({ changed: [] });
    expect(api.createStand).not.toHaveBeenCalled();
    await syncClub(db, api, CLUB_ID, NOW);
    await reapplyQueuedEdits(db, OTHER_USER_ID, NOW);
    expect(await standIds(db)).not.toContain(NEW_ID);
    expect(await loadOutbox(db, ['stand'])).toHaveLength(1);

    // Its own account back: on the map again, then sent with that account's token.
    await reapplyQueuedEdits(db, USER_ID, NOW);
    expect(await standIds(db)).toContain(NEW_ID);
    await sendQueuedEdits(db, api, USER_ID, NOW);
    expect(api.createStand).toHaveBeenCalledTimes(1);
    expect(await loadOutbox(db, ['stand'])).toEqual([]);
  });
});

describe('leaving a club (or the club deleted) on this phone', () => {
  it('drops its waiting edits and notes, never another club’s', async () => {
    const db = await standWaiting();
    const note = { kind: 'stand', deleted: false, name: 'Creek' } as const;
    await recordRefusal(db, { ...note, key: 'stand:a', clubId: CLUB_ID }, REFUSED, NOW);
    await recordRefusal(db, { ...note, key: 'stand:b', clubId: OTHER_CLUB }, REFUSED, NOW);

    await markClubLeft(db, CLUB_ID);
    expect(await loadOutbox(db, OUTBOX_KINDS)).toEqual([]);
    expect((await loadRefusedEdits(db)).map((r) => r.clubId)).toEqual([OTHER_CLUB]);
    // Signed in again: nothing goes to the club left, and no note comes back for it.
    const api = fakeClubApi({ admin: true });
    expect(await sendQueuedEdits(db, api, USER_ID, NOW)).toMatchObject({ refused: 0 });
    expect(api.createStand).not.toHaveBeenCalled();
  });
});

describe('the outbox owner migration', () => {
  it("gives each waiting change the account its club was synced as; a name the phone's one account", async () => {
    const db = createTestDatabase();
    await migrate(db, migrations.slice(0, 32));
    await joinClubFromLink(db, memorySecureStorage(), {
      url: clubJoinUrl(),
      profile: { displayName: 'Max', initials: 'MX' },
      now: NOW,
    });
    // Synced as USER_ID, as a phone on version 32 kept it (today's sync writes later columns).
    await db.runAsync('UPDATE groups SET my_user_id = ? WHERE id = ?', USER_ID, CLUB_ID);
    const waiting = (key: string, kind: string, clubId: string | null) =>
      db.runAsync(
        `INSERT INTO pending_club_sync (key, kind, club_id, payload, queued_at)
         VALUES (?, ?, ?, '{}', ?)`,
        key,
        kind,
        clubId,
        NOW,
      );
    await waiting('stand:mine', 'stand', CLUB_ID);
    await waiting('name', 'name', null);
    await waiting('stand:unknown', 'stand', OTHER_CLUB);

    await migrate(db, migrations);
    const owners = await db.getAllAsync<{ key: string; owner_user_id: string | null }>(
      'SELECT key, owner_user_id FROM pending_club_sync ORDER BY key',
    );
    // Not known: kept, never sent (a newer edit of it takes the editing account).
    expect(owners).toEqual([
      { key: 'name', owner_user_id: USER_ID },
      { key: 'stand:mine', owner_user_id: USER_ID },
      { key: 'stand:unknown', owner_user_id: null },
    ]);
  });
});
