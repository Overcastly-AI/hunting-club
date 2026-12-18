// Needs you: people (guest passes, invites, first hunters), live invites and ordering.

import type { Invite } from '../club/club';
import { CLUB_QR_SCAN_PATH } from '../copy/appWords';
import { inDays, isLiveInvite, needsYou, type NeedsYouInput } from '../needsYou';
import { DAY_MS, HOUR_MS } from '../time';

import {
  CLUB_ID,
  NOW,
  STAMPS,
  iso,
  kinds,
  member,
  settled,
  subscription,
} from '../testing/needsYouFixtures';

function invite(n: number, over: Partial<Invite> = {}): Invite {
  return {
    id: `invite-${n}`,
    clubId: CLUB_ID,
    token: 'ab'.repeat(32),
    role: 'member',
    expiresAt: iso(NOW + 10 * DAY_MS),
    uses: 0,
    ...STAMPS,
    ...over,
  };
}

const ids = (input: NeedsYouInput) => needsYou(input).map((item) => item.id);

describe('needsYou', () => {
  describe('people', () => {
    it('lists guest passes ending within the window, soonest first', () => {
      const members = [
        member(1),
        member(6),
        member(2, { role: 'guest', expiresAt: iso(NOW + 5 * DAY_MS), displayName: 'Cal R.' }),
        member(3, { role: 'guest', expiresAt: iso(NOW + 3 * HOUR_MS), displayName: 'Ann P.' }),
        member(4, { role: 'guest', expiresAt: iso(NOW + 30 * DAY_MS) }),
        member(5, { role: 'guest', expiresAt: iso(NOW - DAY_MS) }),
      ];
      expect(needsYou(settled({ members }))).toEqual([
        {
          id: 'guestPassEnding:user-3',
          kind: 'guestPassEnding',
          title: 'A guest pass ends within a day',
          detail: 'Ann P.',
          action: 'roster',
        },
        {
          id: 'guestPassEnding:user-2',
          kind: 'guestPassEnding',
          title: 'A guest pass ends in 5 days',
          detail: 'Cal R.',
          action: 'roster',
        },
      ]);
    });
  });
});

describe('needsYou', () => {
  describe('people', () => {
    it('counts invites nobody has used that are still open', () => {
      const invites = [
        invite(1),
        invite(2),
        invite(3, { uses: 1 }),
        invite(4, { expiresAt: iso(NOW - HOUR_MS) }),
      ];
      expect(needsYou(settled({ invites }))).toEqual([
        {
          id: 'invitesNotUsed',
          kind: 'invitesNotUsed',
          title: '2 invites not used yet',
          detail: 'Nobody has joined with them.',
          action: 'roster',
        },
      ]);
      expect(needsYou(settled({ invites: [invite(1)] }))[0]?.title).toBe('1 invite not used yet');
    });

    it('asks a club with only its admin to invite its first hunters, linking to the roster', () => {
      const alone = [member(1, { role: 'admin' })];
      expect(needsYou(settled({ members: alone }))).toEqual([
        {
          id: 'inviteFirstHunters',
          kind: 'invitesNotUsed',
          title: 'Invite your first hunters',
          detail: `Make the Club QR code. Members scan it in the app: ${CLUB_QR_SCAN_PATH}.`,
          action: 'roster',
        },
      ]);
      // Guests are not hunters of the club; an invite that has run out is no invite.
      const withGuest = [...alone, member(2, { role: 'guest', expiresAt: iso(NOW + 30 * DAY_MS) })];
      const usedUp = invite(1, { uses: 2, maxUses: 2 });
      expect(ids(settled({ members: withGuest, invites: [usedUp] }))).toEqual([
        'inviteFirstHunters',
      ]);
    });
  });
});

describe('needsYou', () => {
  describe('people', () => {
    it('drops the first-hunters to-do once someone joined, an invite is live, or a list is not loaded', () => {
      const alone = [member(1, { role: 'admin' })];
      expect(kinds(settled())).toEqual([]);
      // A live invite already waiting is the invites-not-used to-do instead.
      expect(ids(settled({ members: alone, invites: [invite(1)] }))).toEqual(['invitesNotUsed']);
      // A member cannot list invites: no to-do from a list that did not load.
      expect(kinds(settled({ members: alone, invites: undefined }))).toEqual([]);
      expect(kinds(settled({ members: undefined, invites: [] }))).toEqual([]);
    });
  });

  describe('isLiveInvite', () => {
    it('is true until the invite expires or its uses run out', () => {
      expect(isLiveInvite(invite(1), NOW)).toBe(true);
      expect(isLiveInvite(invite(1, { uses: 5 }), NOW)).toBe(true);
      expect(isLiveInvite(invite(1, { uses: 1, maxUses: 2 }), NOW)).toBe(true);
      expect(isLiveInvite(invite(1, { uses: 2, maxUses: 2 }), NOW)).toBe(false);
      expect(isLiveInvite(invite(1, { expiresAt: iso(NOW) }), NOW)).toBe(false);
    });
  });

  it('puts billing first, then setup, then people', () => {
    expect(
      kinds({
        club: {},
        subscription: subscription({ status: 'past_due' }),
        members: [member(2, { role: 'guest', expiresAt: iso(NOW + DAY_MS) })],
        invites: [invite(1)],
        mapPacks: [],
        now: NOW,
      }),
    ).toEqual(['paymentProblem', 'noPropertyLine', 'guestPassEnding', 'invitesNotUsed']);
  });
});

describe('inDays', () => {
  it('rounds to whole days and says "within a day" under one', () => {
    expect(inDays(NOW + 3 * HOUR_MS, NOW)).toBe('within a day');
    expect(inDays(NOW + DAY_MS, NOW)).toBe('in 1 day');
    expect(inDays(NOW + 2.6 * DAY_MS, NOW)).toBe('in 3 days');
  });
});
