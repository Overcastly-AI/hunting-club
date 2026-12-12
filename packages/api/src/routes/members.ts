import type { ClubData } from '@huntclub/club-data';
import {
  API_PATHS,
  inviteCreateSchemaAt,
  memberAccessUpdateSchemaAt,
  memberAddSchemaAt,
  MemberProfileUpdateSchema,
  RedeemInviteRequestSchema,
} from '@huntclub/shared';
import type { Route } from '../router';
import { type Ctx, nowOf, route } from './context';

/** The roster. */
export function memberRoutes(data: ClubData): Route<Ctx>[] {
  return [
    route({
      method: 'GET',
      path: API_PATHS.members,
      handle: (c, p) => data.listMembers(c.actor, p.clubId),
    }),
    route({
      method: 'POST',
      path: API_PATHS.members,
      status: 201,
      body: (c) => memberAddSchemaAt(nowOf(c)),
      handle: (c, p, member) => data.addMember(c.actor, p.clubId, member),
    }),
    route({
      method: 'PATCH',
      path: API_PATHS.member,
      body: MemberProfileUpdateSchema,
      handle: (c, p, patch) => data.updateMemberProfile(c.actor, p.clubId, p.userId, patch),
    }),
    route({
      method: 'PUT',
      path: API_PATHS.memberAccess,
      body: (c) => memberAccessUpdateSchemaAt(nowOf(c)),
      handle: (c, p, access) => data.setMemberAccess(c.actor, p.clubId, p.userId, access),
    }),
    // An admin removes someone, or a member leaves (their own id: Leave club).
    route({
      method: 'DELETE',
      path: API_PATHS.member,
      status: 204,
      handle: (c, p) => data.removeMember(c.actor, p.clubId, p.userId),
    }),
  ];
}

/** Invites, and redeeming one. */
export function inviteRoutes(data: ClubData): Route<Ctx>[] {
  return [
    route({
      method: 'GET',
      path: API_PATHS.invites,
      handle: (c, p) => data.listInvites(c.actor, p.clubId),
    }),
    route({
      method: 'POST',
      path: API_PATHS.invites,
      status: 201,
      body: (c) => inviteCreateSchemaAt(nowOf(c)),
      handle: (c, p, invite) => data.createInvite(c.actor, p.clubId, invite),
    }),
    route({
      method: 'DELETE',
      path: API_PATHS.invite,
      status: 204,
      handle: (c, p) => data.deleteInvite(c.actor, p.clubId, p.inviteId),
    }),
    route({
      method: 'POST',
      path: API_PATHS.redeemInvite,
      body: RedeemInviteRequestSchema,
      handle: (c, _p, { token, ...profile }) => data.redeemInvite(c.actor, token, profile),
    }),
  ];
}
