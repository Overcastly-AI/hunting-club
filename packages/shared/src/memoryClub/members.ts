// The in-memory club service's roster and invites, held to the club API's rules (a club keeps
// one admin; a sole admin cannot just leave).
import { ClubApiRequestError } from '../api/apiClient';
import {
  type Invite,
  InviteCreateSchema,
  type Member,
  MemberAccessUpdateSchema,
  MemberProfileUpdateSchema,
} from '../club/club';
import { clubPlanState } from '../entitlement';
import { leaveClubBlock, planKeepsClub } from '../club/clubLeaving';
import { INVITE_TOKEN_BYTES } from '../fields';
import { lastAdminBlock } from '../club/memberActions';
import { type AnsweredCalls, type ClubContext, clubOrThrow, requireAdmin, stamp } from './context';
import { patched, randomBytes } from './data';

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

function member({ data }: ClubContext, userId: string): Member {
  const found = data.members.find((m) => m.userId === userId);
  if (!found) throw new ClubApiRequestError('not_found', 404);
  return found;
}

/** `userId`'s membership with `change` made, saved in place of the old one. */
function saveMember(context: ClubContext, userId: string, change: (was: Member) => Member) {
  const updated = { ...change(member(context, userId)), updatedAt: stamp() };
  context.data.members = context.data.members.map((m) => (m.userId === userId ? updated : m));
  return updated;
}

/** Leaving (the signed-in account's own id): refused as the club service refuses it. */
function checkLeaving(context: ClubContext) {
  const block = leaveClubBlock(context.data.members, context.userId, new Date());
  if (block === 'soleAdmin') {
    const club = clubOrThrow(context);
    const livePlan = planKeepsClub(context.data.subscription);
    const clubs = [{ id: club.id, name: club.name, livePlan }];
    throw new ClubApiRequestError('sole_admin', 409, 'sole_admin', clubs);
  }
  if (block === 'alone') throw new ClubApiRequestError('last_admin', 409);
}

export function memberCalls(
  context: ClubContext,
): AnsweredCalls<'listMembers' | 'updateMemberProfile' | 'setMemberAccess' | 'removeMember'> {
  const { data, userId: me } = context;
  return {
    listMembers: () => [...data.members],
    // Your own name (any member), or anyone's (an admin).
    updateMemberProfile(_clubId, userId, patch) {
      if (userId !== me) requireAdmin(context);
      const profile = MemberProfileUpdateSchema.parse(patch);
      return saveMember(context, userId, (was) => patched(was, profile));
    },
    setMemberAccess(_clubId, userId, access) {
      requireAdmin(context);
      const next = MemberAccessUpdateSchema.parse(access);
      // The club service's own rule: a club keeps one admin.
      if (lastAdminBlock(data.members, member(context, userId), { kind: 'role', role: next.role }))
        throw new ClubApiRequestError('last_admin', 409);
      return saveMember(context, userId, ({ expiresAt: _was, ...rest }) => ({ ...rest, ...next }));
    },
    /** An admin removes someone; or, with the signed-in account's own id, it leaves. */
    removeMember(_clubId, userId) {
      const removed = member(context, userId);
      if (userId === me) checkLeaving(context);
      else {
        requireAdmin(context);
        if (lastAdminBlock(data.members, removed, { kind: 'remove' }))
          throw new ClubApiRequestError('last_admin', 409);
      }
      data.members = data.members.filter((m) => m.userId !== userId);
    },
  };
}

export function inviteCalls(
  context: ClubContext,
): AnsweredCalls<'listInvites' | 'revokeInvite' | 'createInvite'> {
  const { data } = context;
  return {
    listInvites() {
      requireAdmin(context);
      return [...data.invites];
    },
    revokeInvite(_clubId, inviteId) {
      requireAdmin(context);
      if (!data.invites.some((i) => i.id === inviteId))
        throw new ClubApiRequestError('not_found', 404);
      data.invites = data.invites.filter((i) => i.id !== inviteId);
    },
    createInvite(clubId, request) {
      // The club service's own check: an invite nobody could redeem is refused.
      if (clubPlanState(data.subscription, Date.now()) !== 'open') {
        const words = 'invites need an active club subscription';
        throw new ClubApiRequestError('club_inactive', 403, words);
      }
      const now = stamp();
      const invite: Invite = {
        id: crypto.randomUUID(),
        clubId,
        token: hex(randomBytes(INVITE_TOKEN_BYTES)),
        uses: 0,
        ...InviteCreateSchema.parse(request),
        createdAt: now,
        updatedAt: now,
      };
      data.invites = [...data.invites, invite];
      return invite;
    },
  };
}
