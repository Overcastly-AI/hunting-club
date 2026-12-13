// The account's own product events (accountEvents.ts) on an in-memory table: account_created once,
// club_active_day once per account, club and UTC day, the internal flag from the account's email,
// and that deleting an account leaves no row linkable to it.
import { DAY_MS } from '@huntclub/shared';
import { ANONYMOUS, SERVICE, userActor } from '../actor';
import { deleteAccountEvents, deleteUserEvents, recordActivity } from '../accountEvents';
import { createCtx } from '../db';
import { isClubDataError } from '../errors';
import type { UserProfile } from '../productEvents';
import { memoryTable } from '../testing/memoryTable';
import {
  CLUB,
  CREATED,
  firstStand,
  hashOf,
  invite,
  OTHER,
  OTHER_CLUB,
  rows,
  setup,
  storeClub,
  storeMember,
  USER,
} from './productEventsSetup';

const user = userActor(USER);

describe('recordActivity', () => {
  it('records account_created once, dated when the account was made', async () => {
    const { ctx, table } = setup();
    await recordActivity(ctx, user);
    await recordActivity(ctx, user);
    await recordActivity(setup({ table }).ctx, user);
    const created = rows(table, 'account_created');
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ ts: CREATED, PK: 'EVENTS#2026-11-01', internal: false });
    expect(created[0]).not.toHaveProperty('clubId');
    expect(table.items.get(`EVENT_USER#${hashOf(USER)}|ACCOUNT`)).toMatchObject({
      internal: false,
    });
  });

  it('records club_active_day once in 20 requests a day, and again the next UTC day', async () => {
    const { ctx, table, clock } = setup({ members: [USER] });
    for (let i = 0; i < 20; i++) {
      await recordActivity(ctx, user, CLUB);
      clock.at += 60_000;
    }
    // Another container the same day adds nothing either.
    await recordActivity(setup({ table, clock }).ctx, user, CLUB);
    expect(rows(table, 'club_active_day')).toHaveLength(1);
    expect(table.calls.put).toBe(2);
    clock.at += DAY_MS;
    await recordActivity(ctx, user, CLUB);
    const days = rows(table, 'club_active_day').map((r) => r.PK);
    expect(days.sort()).toEqual(['EVENTS#2026-12-12', 'EVENTS#2026-12-13']);
    expect(rows(table, 'account_created')).toHaveLength(1);
  });

  it('dates the account now where no user pool is wired', async () => {
    const { ctx, table } = setup({ events: { userProfile: undefined } });
    await recordActivity(ctx, user);
    expect(rows(table, 'account_created')[0]).toMatchObject({ ts: '2026-12-12T10:00:00.000Z' });
  });
});

describe('recordActivity records nothing', () => {
  it('refuses an anonymous caller or the service, recording nothing', async () => {
    const { ctx, table } = setup();
    for (const actor of [ANONYMOUS, SERVICE]) {
      const refused = await recordActivity(ctx, actor, CLUB).catch((e: unknown) => e);
      expect(isClubDataError(refused, 'not_authenticated')).toBe(true);
    }
    expect(table.items.size).toBe(0);
  });

  it('records nothing without events wired', async () => {
    const plain = memoryTable();
    await recordActivity(createCtx({ client: plain.client, tableName: 't' }), user, CLUB);
    const { ctx, table } = setup({ events: { userKey: () => Promise.resolve(undefined) } });
    await recordActivity(ctx, user, CLUB);
    expect(plain.items.size + table.items.size).toBe(0);
  });

  // Security audit 2026-12-13: a request about a club the account is not in counts no day there.
  it('records no club_active_day for a club the account is not an active member of', async () => {
    const { ctx, table } = setup();
    await recordActivity(ctx, user, OTHER_CLUB);
    storeMember(table, USER, { clubId: OTHER_CLUB, expiresAt: '2026-12-12T09:00:00.000Z' });
    await recordActivity(ctx, user, OTHER_CLUB);
    expect(rows(table, 'club_active_day')).toEqual([]);
    expect(rows(table, 'account_created')).toHaveLength(1);
  });

  it('records nothing for an account the user pool no longer has', async () => {
    const { ctx, table } = setup({ profiles: new Map([[USER, null]]) });
    await recordActivity(ctx, user);
    expect(table.items.size).toBe(0);
  });
});

describe('recordActivity: internal accounts', () => {
  it('marks every event of a +uitest account internal, and a normal one real', async () => {
    const profiles = new Map<string, UserProfile | null>([
      [USER, { email: 'hunter+uitest@gmail.com', createdAt: CREATED }],
      [OTHER, { email: 'hunter@gmail.com', createdAt: CREATED }],
    ]);
    const { ctx, table } = setup({ profiles, members: [USER, OTHER] });
    for (const id of [USER, OTHER]) {
      await recordActivity(ctx, userActor(id), CLUB);
      await invite(ctx, { userId: id, scope: id });
    }
    // A container that has not seen the account reads its marker.
    await invite(setup({ table, profiles }).ctx, { scope: 'later' });
    const byUser = (id: string) => rows(table).filter((r) => r.userHash === hashOf(id));
    expect(byUser(USER).map((r) => r.internal)).toEqual([true, true, true, true]);
    expect(byUser(OTHER).map((r) => r.internal)).toEqual([false, false, false]);
  });

  it('marks an account internal by a listed email', async () => {
    const profiles = new Map([[USER, { email: 'Owner@Example.com', createdAt: CREATED }]]);
    const { ctx, table } = setup({ profiles, listed: ['owner@example.com'] });
    await recordActivity(ctx, user);
    expect(rows(table, 'account_created')[0]).toMatchObject({ internal: true });
  });

  it('never fails the request, and tries the account again after a failed write', async () => {
    const { ctx, table, onError } = setup({ members: [USER] });
    table.failNext(new Error('InternalServerError'));
    await expect(recordActivity(ctx, user, CLUB)).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalled();
    await recordActivity(ctx, user, CLUB);
    expect(rows(table)).toHaveLength(2);
  });
});

async function busyAccount() {
  const s = setup({ members: [USER, OTHER] });
  storeClub(s.table, USER, false);
  await recordActivity(s.ctx, userActor(USER), CLUB);
  await recordActivity(s.ctx, userActor(OTHER), CLUB);
  await invite(s.ctx);
  await firstStand(s.ctx, '2026-12-12T10:00:00.000Z');
  s.clock.at += DAY_MS;
  await recordActivity(s.ctx, userActor(USER), CLUB);
  return s;
}

describe('deleting an account', () => {
  it('leaves no row linkable to the account, and the others’ rows as they were', async () => {
    const { ctx, table } = await busyAccount();
    const others = rows(table).filter((r) => r.userHash === hashOf(OTHER));
    expect(others).toHaveLength(2);
    await deleteUserEvents(ctx, USER);
    const linked = [...table.items.values()].filter((item) =>
      JSON.stringify(item).includes(hashOf(USER)),
    );
    expect(linked).toEqual([]);
    expect(rows(table).filter((r) => r.userHash === hashOf(OTHER))).toEqual(others);
    // Then a request with the still-valid token of the deleted account records nothing again.
    const gone = setup({ table, profiles: new Map([[USER, null]]) });
    await recordActivity(gone.ctx, userActor(USER));
    expect(JSON.stringify([...table.items.values()])).not.toContain(hashOf(USER));
  });

  it('lets only the account itself delete its events', async () => {
    const { ctx, table } = await busyAccount();
    const refused = await deleteAccountEvents(ctx, userActor(OTHER), USER).catch((e: unknown) => e);
    expect(isClubDataError(refused, 'forbidden')).toBe(true);
    await deleteAccountEvents(ctx, userActor(USER), USER);
    expect(JSON.stringify([...table.items.values()])).not.toContain(hashOf(USER));
  });
});

describe('deleteUserEvents', () => {
  it('deletes more rows than one round of deletes, and is safe to send again', async () => {
    const { ctx, table } = setup();
    for (let i = 0; i < 60; i++) await invite(ctx, { scope: `invite-${i}` });
    await deleteUserEvents(ctx, USER);
    await deleteUserEvents(ctx, USER);
    expect(table.items.size).toBe(0);
  });

  it('has nothing to delete without events or a key', async () => {
    const plain = memoryTable();
    await deleteUserEvents(createCtx({ client: plain.client, tableName: 't' }), USER);
    const { ctx, table } = setup({ events: { userKey: () => Promise.resolve(undefined) } });
    await deleteUserEvents(ctx, USER);
    expect(plain.calls.query + table.calls.query).toBe(0);
  });

  it('fails loudly when the key cannot be read, so the deletion is sent again', async () => {
    const denied = new Error('AccessDenied');
    const { ctx } = setup({ events: { userKey: () => Promise.reject(denied) } });
    await expect(deleteUserEvents(ctx, USER)).rejects.toBe(denied);
  });
});
