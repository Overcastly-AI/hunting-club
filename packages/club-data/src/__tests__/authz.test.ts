// The authorization rules as a matrix (no database): every policy against every
// kind of caller. The DynamoDB Local tests check the same rules end to end.
import type { Member, MemberRole } from '@huntclub/shared';
import { ANONYMOUS, SERVICE, userActor } from '../actor';
import {
  type Access,
  POLICIES,
  type Policy,
  authorize,
  can,
  isActiveMembership,
  requireUser,
} from '../authz';

const NOW = new Date('2026-11-26T12:00:00.000Z');
const CLUB = '00000000-0000-4000-8000-000000000001';
const ME = '00000000-0000-4000-8000-0000000000aa';
const OTHER = '00000000-0000-4000-8000-0000000000bb';

function membership(role: MemberRole, expiresAt?: string): Member {
  return {
    clubId: CLUB,
    userId: ME,
    displayName: 'Me',
    initials: 'ME',
    role,
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    ...(expiresAt ? { expiresAt } : {}),
  };
}

const CALLERS: Record<string, Access> = {
  admin: { actor: userActor(ME), membership: membership('admin'), now: NOW },
  member: { actor: userActor(ME), membership: membership('member'), now: NOW },
  guest: {
    actor: userActor(ME),
    membership: membership('guest', '2026-11-27T00:00:00.000Z'),
    now: NOW,
  },
  expiredGuest: {
    actor: userActor(ME),
    membership: membership('guest', '2026-11-25T00:00:00.000Z'),
    now: NOW,
  },
  outsider: { actor: userActor(ME), membership: undefined, now: NOW },
  service: { actor: SERVICE, membership: undefined, now: NOW },
  anonymous: { actor: ANONYMOUS, membership: undefined, now: NOW },
};
type Caller = keyof typeof CALLERS;

const MEMBERS: Caller[] = ['admin', 'member', 'guest', 'service'];
const ADMINS: Caller[] = ['admin', 'service'];
const SERVICE_ONLY: Caller[] = ['service'];

/** Who passes each club-wide policy. */
const EXPECTED: Record<
  Exclude<
    Policy,
    | 'editMemberProfile'
    | 'removeMember'
    | 'reportAppLevel'
    | 'readHarvest'
    | 'writeOwnHarvest'
    | 'deleteHarvest'
    | 'deleteAccount'
  >,
  Caller[]
> = {
  readClub: MEMBERS,
  updateClub: ADMINS,
  setLocationPolicy: ADMINS,
  createClub: SERVICE_ONLY,
  deleteClub: ADMINS,
  readClubSecret: ADMINS,
  writeClubSecret: ADMINS,
  readRoster: MEMBERS,
  addMember: SERVICE_ONLY,
  setMemberAccess: ADMINS,
  manageInvites: ADMINS,
  readPlaces: MEMBERS,
  searchAddress: MEMBERS,
  writePlaces: ADMINS,
  readMapPacks: MEMBERS,
  requestMapPack: ADMINS,
  writeMapPacks: SERVICE_ONLY,
  readSubscription: ADMINS,
  readEntitlement: MEMBERS,
  manageBilling: ADMINS,
  writeBilling: SERVICE_ONLY,
  readStripeEvents: SERVICE_ONLY,
  writeMetrics: SERVICE_ONLY,
};

const self = { userId: ME };

const someoneElse = { userId: OTHER };

const harvest = (owner: string, shared: boolean) => ({ userId: owner, shared });

describe('club-wide policies', () => {
  it('covers every policy', () => {
    const resourcePolicies = [
      'editMemberProfile',
      'removeMember',
      'reportAppLevel',
      'readHarvest',
      'writeOwnHarvest',
      'deleteHarvest',
      'deleteAccount',
    ];
    expect([...Object.keys(EXPECTED), ...resourcePolicies].sort()).toEqual(
      Object.keys(POLICIES).sort(),
    );
  });

  for (const [policy, allowed] of Object.entries(EXPECTED)) {
    for (const caller of Object.keys(CALLERS)) {
      const expected = allowed.includes(caller);
      it(`${policy}: ${caller} ${expected ? 'may' : 'may not'}`, () => {
        expect(can(CALLERS[caller]!, policy as keyof typeof EXPECTED)).toBe(expected);
      });
    }
  }
});

describe('resource policies', () => {
  it.each([
    ['member', self, true],
    ['member', someoneElse, false],
    ['admin', someoneElse, true],
    ['expiredGuest', self, false],
    ['outsider', self, false],
    ['service', someoneElse, true],
  ] as const)('editMemberProfile / removeMember: %s on %o → %s', (caller, target, expected) => {
    expect(can(CALLERS[caller]!, 'editMemberProfile', target)).toBe(expected);
    expect(can(CALLERS[caller]!, 'removeMember', target)).toBe(expected);
  });

  it.each([
    ['member', self, true],
    ['guest', self, true],
    ['admin', someoneElse, false],
    ['expiredGuest', self, false],
    ['outsider', self, false],
    ['anonymous', self, false],
    ['service', someoneElse, true],
  ] as const)('reportAppLevel (only their own app): %s on %o → %s', (caller, target, expected) => {
    expect(can(CALLERS[caller]!, 'reportAppLevel', target)).toBe(expected);
  });

  it.each([
    ['member', self, true],
    ['admin', self, true],
    ['expiredGuest', self, true],
    ['outsider', self, true],
    ['admin', someoneElse, false],
    ['anonymous', self, false],
    ['service', someoneElse, true],
  ] as const)(
    'deleteAccount (only their own, whatever their role): %s on %o → %s',
    (caller, target, expected) => {
      expect(can(CALLERS[caller]!, 'deleteAccount', target)).toBe(expected);
    },
  );
});

describe('resource policies', () => {
  it.each([
    ['member', harvest(ME, false), true],
    ['member', harvest(OTHER, true), true],
    ['member', harvest(OTHER, false), false],
    ['admin', harvest(OTHER, false), false],
    ['guest', harvest(OTHER, true), true],
    ['expiredGuest', harvest(ME, false), false],
    ['outsider', harvest(OTHER, true), false],
  ] as const)('readHarvest: %s on %o → %s', (caller, h, expected) => {
    expect(can(CALLERS[caller]!, 'readHarvest', h)).toBe(expected);
  });

  it.each([
    ['member', harvest(ME, true), true],
    ['member', harvest(OTHER, true), false],
    ['admin', harvest(OTHER, true), false],
    ['expiredGuest', harvest(ME, true), false],
  ] as const)('writeOwnHarvest: %s on %o → %s', (caller, h, expected) => {
    expect(can(CALLERS[caller]!, 'writeOwnHarvest', h)).toBe(expected);
  });

  it.each([
    ['member', harvest(ME, false), true],
    ['member', harvest(OTHER, true), false],
    ['admin', harvest(OTHER, true), true],
    ['admin', harvest(OTHER, false), false],
  ] as const)('deleteHarvest: %s on %o → %s', (caller, h, expected) => {
    expect(can(CALLERS[caller]!, 'deleteHarvest', h)).toBe(expected);
  });
});

describe('authorize', () => {
  const throwsCode = (access: Access, code: string) =>
    expect(() => authorize(access, 'readClub')).toThrow(expect.objectContaining({ code }));

  it('anonymous callers get not_authenticated', () =>
    throwsCode(CALLERS.anonymous!, 'not_authenticated'));
  it('signed-in callers who are not active members get no_club_access', () => {
    throwsCode(CALLERS.outsider!, 'no_club_access');
    throwsCode(CALLERS.expiredGuest!, 'no_club_access');
  });
  it("members refused an admin's rule get forbidden: still the club's member", () =>
    expect(() => authorize(CALLERS.member!, 'readSubscription')).toThrow(
      expect.objectContaining({ code: 'forbidden' }),
    ));
  it("another's account and the service's own rules are forbidden: not about a club", () => {
    expect(() => authorize(CALLERS.outsider!, 'deleteAccount', { userId: OTHER })).toThrow(
      expect.objectContaining({ code: 'forbidden' }),
    );
    expect(() => authorize(CALLERS.outsider!, 'writeMetrics')).toThrow(
      expect.objectContaining({ code: 'forbidden' }),
    );
  });
  it('passes silently when allowed', () => {
    expect(() => authorize(CALLERS.member!, 'readClub')).not.toThrow();
  });
});

describe('guest pass expiry (isActiveMembership, as the repository reads it from authz)', () => {
  const at = (iso: string) => new Date(iso);
  const pass = membership('guest', '2026-11-27T00:00:00.000Z');

  it('is active up to its expiry instant and closed from it, with no grace', () => {
    expect(isActiveMembership(pass, at('2026-11-26T23:59:59.999Z'))).toBe(true);
    expect(isActiveMembership(pass, at('2026-11-27T00:00:00.000Z'))).toBe(false);
    const access = (now: string): Access => ({
      actor: userActor(ME),
      membership: pass,
      now: at(now),
    });
    expect(can(access('2026-11-26T23:59:59.999Z'), 'readClub')).toBe(true);
    expect(can(access('2026-11-27T00:00:00.000Z'), 'readClub')).toBe(false);
  });

  it('never ends for admins and members (no expiry)', () => {
    expect(isActiveMembership(membership('member'), at('2100-01-01T00:00:00.000Z'))).toBe(true);
  });
});

describe('requireUser', () => {
  it("is the signed-in user's id", () => {
    expect(requireUser(userActor(ME))).toBe(ME);
  });

  it.each([
    ['the service', SERVICE],
    ['an anonymous caller', ANONYMOUS],
  ])('refuses %s (no user id to act as) with not_authenticated', (_who, actor) => {
    expect(() => requireUser(actor)).toThrow(
      expect.objectContaining({ code: 'not_authenticated' }),
    );
  });
});
