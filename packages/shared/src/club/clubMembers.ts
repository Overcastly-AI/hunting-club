// Club members as zod schemas (club.ts): the stored member, profile and access updates, adding,
// joining and redeeming, and guest expiry.

import { z } from 'zod';
import { DATE_PROBLEMS, isGuestPassEndInReach } from '../dateBounds';
import {
  displayNameSchema,
  initialsSchema,
  storedDisplayNameSchema,
  storedInitialsSchema,
} from '../names';
import { MemberRoleSchema } from '../enumSchemas';
import { idSchema, timestampSchema, uint32Schema, userIdSchema } from '../fields';

import { timestamps } from './clubRecord';

// Members ------------------------------------------------------------------------

/** A member's profile as they (or an admin) enter it: the shared name rules (names.ts). */
const memberProfile = {
  displayName: displayNameSchema,
  initials: initialsSchema,
  /** Meshtastic node number of the member's radio. */
  nodeId: uint32Schema.optional(),
};

/**
 * What the member's app can do (APP_FEATURE_LEVELS). Only that member's own app reports it (its
 * club sync, and its invite redemption), and the club API only ever raises it; never an admin.
 */
const appLevelSchema = z.number().int().min(0).max(1000);

/** A membership counts until its guest pass expires (the club API's rule, and the editors'). */
export function isActiveMembership(member: Pick<Member, 'expiresAt'>, now: Date): boolean {
  return member.expiresAt === undefined || Date.parse(member.expiresAt) > now.getTime();
}

/** Only guest passes expire. (Admins and members never do, so seat counts stay exact.) */
const memberAccess = {
  role: MemberRoleSchema,
  expiresAt: timestampSchema.optional(),
};

const onlyGuestsExpire = (m: { role?: string; expiresAt?: string | undefined }) =>
  m.expiresAt === undefined || m.role === 'guest';

const ONLY_GUESTS_EXPIRE = { message: 'only guest memberships can expire', path: ['expiresAt'] };

/**
 * The refinement that holds a guest pass's end (`field`: a member's `expiresAt`, an invite's
 * `memberExpiresAt`) within GUEST_PASS_DAYS_MAX of `now` (dateBounds.ts). Inputs only: stored
 * memberships and invites are read as they are.
 */
export const guestPassInReach = <K extends string>(
  now: Date,
  field: K,
): [(i: { [F in K]?: string | undefined }) => boolean, { message: string; path: string[] }] => [
  (i) => i[field] === undefined || isGuestPassEndInReach(i[field], now),
  { message: DATE_PROBLEMS.guestPassTooLong, path: [field] },
];

export const MemberSchema = z
  .object({
    clubId: idSchema,
    userId: userIdSchema,
    ...memberProfile,
    appLevel: appLevelSchema.optional(),
    displayName: storedDisplayNameSchema,
    initials: storedInitialsSchema,
    ...memberAccess,
    ...timestamps,
  })
  .refine(onlyGuestsExpire, ONLY_GUESTS_EXPIRE);

export type Member = z.infer<typeof MemberSchema>;

/**
 * What a member may change about themselves (admins may change it for anyone, but `appLevel`:
 * only the member's own app reports that, and only upwards; the club API enforces both).
 */
export const MemberProfileUpdateSchema = z
  .strictObject({ ...memberProfile, appLevel: appLevelSchema })
  .partial();

export type MemberProfileUpdate = z.input<typeof MemberProfileUpdateSchema>;

/** Admin-only: role and guest-pass expiry. */
export const MemberAccessUpdateSchema = z
  .strictObject(memberAccess)
  .refine(onlyGuestsExpire, ONLY_GUESTS_EXPIRE);

export type MemberAccessUpdate = z.input<typeof MemberAccessUpdateSchema>;

/** MemberAccessUpdateSchema as of `now` (the club API's clock): a guest pass ends within reach. */
export const memberAccessUpdateSchemaAt = (now: Date) =>
  MemberAccessUpdateSchema.refine(...guestPassInReach(now, 'expiresAt'));

/** Admin adds someone to the roster directly. */
export const MemberAddSchema = z
  .strictObject({
    userId: userIdSchema,
    ...memberProfile,
    role: MemberRoleSchema.default('member'),
    expiresAt: memberAccess.expiresAt,
  })
  .refine(onlyGuestsExpire, ONLY_GUESTS_EXPIRE);

export type MemberAdd = z.input<typeof MemberAddSchema>;

/** MemberAddSchema as of `now` (the club API's clock): a guest pass ends within reach. */
export const memberAddSchemaAt = (now: Date) =>
  MemberAddSchema.refine(...guestPassInReach(now, 'expiresAt'));

/** The joining user's profile when redeeming an invite. */
export const MemberJoinSchema = z.strictObject({
  displayName: memberProfile.displayName,
  initials: memberProfile.initials,
});

export type MemberJoin = z.input<typeof MemberJoinSchema>;

/**
 * The joining profile plus what the joining app can do (sent by apps from Milestone 17 on; none
 * from an older app): a club under Zone only admits only an app that knows the policy.
 */
export const MemberRedeemSchema = MemberJoinSchema.extend({ appLevel: appLevelSchema.optional() });

export type MemberRedeem = z.input<typeof MemberRedeemSchema>;

/**
 * A typed name and initials as they are saved (name normalized, initials upper case: the same
 * schema the club API saves them through), or null when they break the shared name rules. The
 * app's name prompt and the web's both use it.
 */
export function parseMemberProfile(input: MemberJoin): MemberJoin | null {
  const result = MemberJoinSchema.safeParse(input);
  return result.success ? result.data : null;
}
