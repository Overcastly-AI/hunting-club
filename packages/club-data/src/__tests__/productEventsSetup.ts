// Shared fixtures for the product-event unit tests (productEvents.test.ts, accountEvents.test.ts):
// a context on an in-memory table with events wired, and the rows it holds.
import { createHmac } from 'node:crypto';
import type { Member } from '@huntclub/shared';
import type { ProductEventName } from '@huntclub/shared/productEvents';
import { userActor } from '../actor';
import { createCtx, type Ctx } from '../db';
import { keys } from '../items';
import { CLUB_STANDARD_PLAN_ID } from '../plans';
import {
  emitEvent,
  emitFirstInClub,
  type EventInput,
  type ProductEventsOptions,
  type UserProfile,
} from '../productEvents';
import { memberItem } from '../repository/members';
import { memoryTable, type MemoryTable } from '../testing/memoryTable';

const KEY = new Uint8Array(32).fill(7);
export const USER = '64d824c8-a0d1-70a9-fdfc-1f8138e91b49';
export const OTHER = '00000000-0000-4000-8000-0000000000bb';
export const CLUB = '00000000-0000-4000-8000-000000000001';
/** A club nobody in these tests is an active member of. */
export const OTHER_CLUB = '00000000-0000-4000-8000-000000000002';
export const CREATED = '2026-11-01T08:00:00.000Z';
export const hashOf = (userId: string) => createHmac('sha256', KEY).update(userId).digest('hex');

interface Setup {
  table?: MemoryTable;
  clock?: { at: number };
  listed?: string[];
  operators?: string[];
  profiles?: Map<string, UserProfile | null>;
  events?: Partial<ProductEventsOptions>;
  /** Accounts stored as members of CLUB (club_active_day counts only a club's own members). */
  members?: string[];
}

export function setup(options: Setup = {}) {
  const table = options.table ?? memoryTable();
  const clock = options.clock ?? { at: Date.parse('2026-12-12T10:00:00.000Z') };
  const onError = jest.fn();
  const profiles = options.profiles ?? new Map<string, UserProfile | null>();
  for (const userId of options.members ?? []) storeMember(table, userId);
  const ctx = createCtx({
    client: table.client,
    tableName: 't',
    now: () => new Date(clock.at),
    operators: () => Promise.resolve(new Set(options.operators ?? [])),
    events: {
      userKey: () => Promise.resolve(KEY),
      internalAccounts: () => Promise.resolve(new Set(options.listed ?? [])),
      userProfile: (userId) =>
        Promise.resolve(profiles.has(userId) ? profiles.get(userId)! : { createdAt: CREATED }),
      onError,
      ...options.events,
    },
  });
  return { ctx, table, clock, onError, profiles };
}

/** The event rows in the table (never the markers). */
export const rows = (table: MemoryTable, event?: ProductEventName) =>
  [...table.items.values()].filter(
    (item) =>
      String(item.PK).startsWith('EVENTS#') && (event === undefined || item.event === event),
  );

export const invite = (ctx: Ctx, overrides: Partial<EventInput<'invite_created'>> = {}) =>
  emitEvent(ctx, {
    event: 'invite_created',
    userId: USER,
    clubId: CLUB,
    at: '2026-12-12T10:00:00.000Z',
    scope: 'invite-1',
    extras: { role: 'member' },
    ...overrides,
  });

export const firstStand = (ctx: Ctx, at: string) =>
  emitFirstInClub(ctx, 'stand_created', userActor(USER), CLUB, at);

/** Writes a membership straight to the table (CLUB, a member, unless told otherwise). */
export function storeMember(
  table: MemoryTable,
  userId: string,
  fields: Partial<Pick<Member, 'clubId' | 'role' | 'expiresAt'>> = {},
) {
  const role = fields.expiresAt === undefined ? 'member' : 'guest';
  table.store(
    memberItem({
      clubId: CLUB,
      userId,
      displayName: 'Hunter',
      initials: 'HU',
      role,
      createdAt: CREATED,
      updatedAt: CREATED,
      ...fields,
    }),
  );
}

/** Writes the club (made by `createdBy`) and its Stripe subscription straight to the table. */
export function storeClub(table: MemoryTable, createdBy: string, livemode?: boolean) {
  table.store({ ...keys.club(CLUB), id: CLUB, createdBy });
  if (livemode === undefined) return;
  table.store({
    ...keys.subscription(CLUB),
    clubId: CLUB,
    planId: CLUB_STANDARD_PLAN_ID,
    status: 'active',
    stripeCustomerId: 'cus_1',
    stripeSubscriptionId: 'sub_1',
    livemode,
    createdAt: CREATED,
    updatedAt: CREATED,
  });
}
