import { clubChannelSet, encodeJoinUrl, generatePartyChannelSet } from '@huntclub/mesh';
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
