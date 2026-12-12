// The zod schemas of the domain enums (enums.ts holds the values, their types and labels).
import { z } from 'zod';
import {
  HARVEST_SEXES,
  INVITE_ROLES,
  LOCATION_POLICIES,
  MEMBER_ROLES,
  STAND_TYPES,
  SUBSCRIPTION_SOURCES,
  SUBSCRIPTION_STATUSES,
  type InviteRole,
} from './enums';

export const MemberRoleSchema = z.enum(MEMBER_ROLES);
/** Roles an invite may grant (never admin: admins are promoted by another admin). */
export const InviteRoleSchema = z.enum(INVITE_ROLES as [InviteRole, ...InviteRole[]]);
export const StandTypeSchema = z.enum(STAND_TYPES);
export const LocationPolicySchema = z.enum(LOCATION_POLICIES);
export const HarvestSexSchema = z.enum(HARVEST_SEXES);
export const SubscriptionStatusSchema = z.enum(SUBSCRIPTION_STATUSES);
export const SubscriptionSourceSchema = z.enum(SUBSCRIPTION_SOURCES);
