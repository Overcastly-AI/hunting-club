/**
 * Waiting club changes that will never be sent: a club that ended on this phone (left, deleted,
 * or this account taken off its roster: markClubLeft), or an account that was deleted. They go
 * with it, so they never come back later as notes about a club already left, and a harvest that
 * was waiting for the club is on this phone only again (never shown as waiting for signal).
 */
import type { SqlStatements } from '../db/types';
import { harvestUploadsDropped } from '../harvest/clubUpload';
import { dropFromOutbox } from './outbox';
import { dismissClubRefusals } from './refusals';

/** Drops the club's waiting changes (its own account's) and its refusal notes. */
export async function forgetClubChanges(tx: SqlStatements, clubId: string): Promise<void> {
  await harvestUploadsDropped(tx, await dropFromOutbox(tx, { clubId }));
  await dismissClubRefusals(tx, clubId);
}

/** Drops every change a deleted account was waiting to send (its name, its harvests). */
export async function forgetAccountChanges(tx: SqlStatements, userId: string): Promise<void> {
  await harvestUploadsDropped(tx, await dropFromOutbox(tx, { ownerUserId: userId }));
}
