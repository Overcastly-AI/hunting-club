// Club invites as zod schemas (club.ts).

import { z } from 'zod';
import { DATE_PROBLEMS, isInviteExpiryInReach } from '../dateBounds';
import { InviteRoleSchema } from '../enumSchemas';
import { idSchema, inviteTokenSchema, timestampSchema, userIdSchema } from '../fields';

import { timestamps } from './clubRecord';
import { guestPassInReach } from './clubMembers';

// Invites ---------------------------------------------------------------------------

const inviteGrant = {
  role: InviteRoleSchema,
  /** Guest passes only: when the resulting membership expires. */
  memberExpiresAt: timestampSchema.optional(),
  expiresAt: timestampSchema,
  maxUses: z.number().int().positive().optional(),
};

const onlyGuestPassesExpire = (i: { role?: string; memberExpiresAt?: string | undefined }) =>
  i.memberExpiresAt === undefined || i.role === 'guest';

const ONLY_GUEST_PASSES_EXPIRE = {
  message: 'only guest invites set a membership expiry',
  path: ['memberExpiresAt'],
};

export const InviteSchema = z
  .object({
    id: idSchema,
    clubId: idSchema,
    token: inviteTokenSchema,
    ...inviteGrant,
    uses: z.number().int().min(0),
    createdBy: userIdSchema.optional(),
    ...timestamps,
  })
  .refine(onlyGuestPassesExpire, ONLY_GUEST_PASSES_EXPIRE)
  .refine((i) => i.maxUses === undefined || i.uses <= i.maxUses, {
    message: 'uses cannot exceed maxUses',
    path: ['uses'],
  });

export type Invite = z.infer<typeof InviteSchema>;

export const InviteCreateSchema = z
  .strictObject({ ...inviteGrant, role: inviteGrant.role.default('member') })
  .refine(onlyGuestPassesExpire, ONLY_GUEST_PASSES_EXPIRE)
  // A guest invite always says when the pass ends (stored invites from before are read as they are).
  .refine((i) => i.role !== 'guest' || i.memberExpiresAt !== undefined, {
    message: 'a guest invite needs a membership expiry',
    path: ['memberExpiresAt'],
  });

export type InviteCreate = z.input<typeof InviteCreateSchema>;

/**
 * InviteCreateSchema as of `now` (the caller's clock): the invite and its guest pass end later,
 * the invite within INVITE_DAYS_MAX and the guest pass within GUEST_PASS_DAYS_MAX (dateBounds.ts).
 */
export const inviteCreateSchemaAt = (now: Date) =>
  InviteCreateSchema.refine((i) => Date.parse(i.expiresAt) > now.getTime(), {
    message: 'the invite must expire in the future',
    path: ['expiresAt'],
  })
    .refine((i) => isInviteExpiryInReach(i.expiresAt, now), {
      message: DATE_PROBLEMS.inviteTooLong,
      path: ['expiresAt'],
    })
    .refine(
      (i) => i.memberExpiresAt === undefined || Date.parse(i.memberExpiresAt) > now.getTime(),
      {
        message: 'the guest pass must expire in the future',
        path: ['memberExpiresAt'],
      },
    )
    .refine(...guestPassInReach(now, 'memberExpiresAt'));
