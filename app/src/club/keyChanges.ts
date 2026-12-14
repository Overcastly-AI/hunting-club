/**
 * A Club QR code scanned for a club already on this phone under another radio key is held, never
 * put on the radio, until the club redeems its invite online (clubSecrets.ts holdClubKeyChange).
 * Then it replaces the club's key; a refused one is dropped and said like any refused invite.
 */
import { ChannelUrlError, decodeJoinUrl, type JoinLink } from '@huntclub/mesh';
import type { ClubApiClient } from '@huntclub/shared';

import type { SecureStorage } from '../storage/secure';
import { applyClubKeyChange, dropClubKeyChanges, loadClubKeyChanges } from './clubSecrets';
import { type InviteRefusal, InviteRefusedError, redeemClubInvite } from './invites';

/** The invite a held code carries for its club, or undefined when it is not that club's code. */
function heldInviteOf(link: string, clubId: string): string | undefined {
  let target: JoinLink['target'];
  try {
    ({ target } = decodeJoinUrl(link));
  } catch (error) {
    if (error instanceof ChannelUrlError) return undefined;
    throw error;
  }
  return target.kind === 'club' && target.clubId === clubId ? target.inviteToken : undefined;
}

/**
 * Redeems the invite of every held code (signed in, online). A redeemed one becomes its club's
 * key; a refused one is dropped and returned; one that could not be sent (offline) waits for the
 * next sync. Never logs a key or a link.
 */
export async function redeemClubKeyChanges(
  api: ClubApiClient,
  secrets: Pick<SecureStorage, 'get' | 'set' | 'delete'>,
): Promise<{ clubId: string; reason: InviteRefusal }[]> {
  const refused: { clubId: string; reason: InviteRefusal }[] = [];
  for (const [clubId, change] of Object.entries(await loadClubKeyChanges(secrets))) {
    const { displayName, initials } = change;
    try {
      const token = heldInviteOf(change.link, clubId);
      if (!token) throw new InviteRefusedError('invite_not_found');
      await redeemClubInvite(api, clubId, { token, displayName, initials });
      await applyClubKeyChange(secrets, clubId, change);
    } catch (error) {
      if (!(error instanceof InviteRefusedError)) continue; // offline: tried again next sync
      refused.push({ clubId, reason: error.reason });
      await dropClubKeyChanges(secrets, [clubId]);
    }
  }
  return refused;
}
