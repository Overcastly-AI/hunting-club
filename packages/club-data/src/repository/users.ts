/**
 * One account's record across clubs (keys.user): how many clubs it created (CLUBS_PER_USER_MAX)
 * and the club whose Checkout took its one free trial (billing.ts claimTrial). Only club-data's
 * own rules read it; no route returns it.
 */
import { CLUBS_PER_USER_MAX, idSchema, timestampSchema, userIdSchema } from '@huntclub/shared';
import { z } from 'zod';
import type { TxItem } from '../db';
import { keys } from '../items';

export const AccountSchema = z.object({
  userId: userIdSchema,
  clubsCreated: z.number().int().min(0).optional(),
  /** The club whose Checkout started with this account's free trial. */
  trialClubId: idSchema.optional(),
  trialUsedAt: timestampSchema.optional(),
});
export type Account = z.infer<typeof AccountSchema>;

/** createClub's transaction item: the new club counts against its creator's CLUBS_PER_USER_MAX. */
export const countClubCreated = (userId: string): TxItem => ({
  update: keys.user(userId),
  set: 'SET userId = :userId, clubsCreated = if_not_exists(clubsCreated, :zero) + :one',
  condition: 'attribute_not_exists(clubsCreated) OR clubsCreated < :max',
  values: { ':userId': userId, ':zero': 0, ':one': 1, ':max': CLUBS_PER_USER_MAX },
});
