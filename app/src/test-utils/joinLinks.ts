import {
  CLUB_CHANNEL_NAME,
  channelSetAtSlot,
  clubChannelSet,
  encodeJoinUrl,
  frequencySlot,
  generatePartyChannelSet,
} from '@huntclub/mesh';
import { seededRandom } from '@huntclub/mesh/testing';
import type { LocationPolicy } from '@huntclub/shared';

import { CLUB_CHANNEL_KEY, CLUB_ID, INVITE_TOKEN } from './fakeClubApi';

/**
 * A Club QR code link as the admin's app builds it (the mesh package's one builder); with
 * `clubName`, the link names its club as the web admin's codes do; `channelKey` gives another
 * club its own radio key.
 */
export function clubJoinUrl(
  clubId = CLUB_ID,
  inviteToken = INVITE_TOKEN,
  clubName?: string,
  channelKey = CLUB_CHANNEL_KEY,
  /** The club's location policy, as a newer Club QR code carries it. */
  policy?: LocationPolicy,
): string {
  return encodeJoinUrl({
    channelSet: clubChannelSet(channelKey),
    target: {
      kind: 'club',
      clubId,
      inviteToken,
      ...(clubName ? { clubName } : {}),
      ...(policy ? { policy } : {}),
    },
  });
}

/** A Party QR code link (another party's), which the club join screen sends elsewhere. */
export const partyJoinUrl = () =>
  encodeJoinUrl({
    channelSet: generatePartyChannelSet({ random: seededRandom(8) }),
    target: { kind: 'party', partyId: 'p1' },
  });

/** A Party QR code from a member of the club (CLUB_CHANNEL_KEY): pinned to the club's slot. */
export function clubPartyJoinUrl(): string {
  const club = clubChannelSet(CLUB_CHANNEL_KEY).loraConfig!;
  const party = generatePartyChannelSet({ random: seededRandom(8) });
  return encodeJoinUrl({
    channelSet: channelSetAtSlot(party, frequencySlot(club, CLUB_CHANNEL_NAME)!, club),
    target: { kind: 'party', partyId: 'p1' },
  });
}
