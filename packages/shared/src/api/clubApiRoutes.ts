// The club API's account, roster and place routes (apiClient.ts): each takes the client's `call`.
import { z } from 'zod';
import { API_PATHS } from './apiPaths';
import { type ClubCreateRequest, ClubCreateRequestSchema, MyClubSchema } from './api';
import {
  type PropertyCreate,
  PropertyCreateSchema,
  PropertySchema,
  type PropertyUpdate,
  PropertyUpdateSchema,
  type ZoneCreate,
  ZoneCreateSchema,
  ZoneSchema,
  type ZoneUpdate,
  ZoneUpdateSchema,
  type HarvestCreate,
  harvestCreateSchemaAt,
  HarvestSchema,
  type HarvestUpdate,
  harvestUpdateSchemaAt,
  ClubSchema,
  type ClubUpdate,
  ClubUpdateSchema,
  type InviteCreate,
  InviteCreateSchema,
  InviteSchema,
  type MemberProfileUpdate,
  MemberProfileUpdateSchema,
  type MemberAccessUpdate,
  MemberAccessUpdateSchema,
  MemberSchema,
  PlanSchema,
  type StandCreate,
  StandCreateSchema,
  StandSchema,
  type StandUpdate,
  StandUpdateSchema,
} from '../club/club';

import { clubParams, type ApiCall } from './clubApiCall';

/** The account and its clubs: plans, my clubs, deleting the account, and a club itself. */
export const accountRoutes = (call: ApiCall) => ({
  listPlans: () => call('GET', API_PATHS.plans, {}, z.array(PlanSchema)),
  listMyClubs: () => call('GET', API_PATHS.myClubs, {}, z.array(MyClubSchema)),
  /**
   * Deletes the signed-in account and what the club service keeps about it. Refused with
   * `sole_admin` (the error's `clubs`) while it is the only admin of a club that needs one.
   */
  deleteMyAccount: () => call('DELETE', API_PATHS.me, {}, z.undefined()),
  /** Starts a club; the caller becomes its first admin. */
  createClub: async (request: ClubCreateRequest) =>
    call('POST', API_PATHS.clubs, {}, ClubSchema, ClubCreateRequestSchema.parse(request)),
  getClub: (clubId: string) => call('GET', API_PATHS.club, clubParams(clubId), ClubSchema),
  /**
   * Admin: deletes the club and everything the club service keeps for it (Delete club). Refused
   * with `plan_active` while its plan still bills (cancel it on Billing first).
   */
  deleteClub: (clubId: string) => call('DELETE', API_PATHS.club, clubParams(clubId), z.undefined()),
  /** Admin: changes the club's name, region or overdue grace. */
  updateClub: async (clubId: string, patch: ClubUpdate) =>
    call('PATCH', API_PATHS.club, clubParams(clubId), ClubSchema, ClubUpdateSchema.parse(patch)),
});

/** A club's roster: members, their profiles and access. */
export const memberRoutes = (call: ApiCall) => ({
  listMembers: (clubId: string) =>
    call('GET', API_PATHS.members, clubParams(clubId), z.array(MemberSchema)),
  /** Name and initials: a member's own (any member), or anyone's (admins). */
  updateMemberProfile: async (clubId: string, userId: string, patch: MemberProfileUpdate) =>
    call(
      'PATCH',
      API_PATHS.member,
      { clubId, userId },
      MemberSchema,
      MemberProfileUpdateSchema.parse(patch),
    ),
  /**
   * Admin: a member's role and guest pass end. The club keeps one admin (refused `last_admin`).
   * The club API holds the pass to a year from its own clock.
   */
  setMemberAccess: async (clubId: string, userId: string, access: MemberAccessUpdate) =>
    call(
      'PUT',
      API_PATHS.memberAccess,
      { clubId, userId },
      MemberSchema,
      MemberAccessUpdateSchema.parse(access),
    ),
  /**
   * Admin: takes someone off the roster; or, with their own id, a member leaves (Leave club).
   * The club's only admin can't leave: `sole_admin` while others are on it, `last_admin` alone.
   */
  removeMember: (clubId: string, userId: string) =>
    call('DELETE', API_PATHS.member, { clubId, userId }, z.undefined()),
});

/** A club's invites. */
export const inviteRoutes = (call: ApiCall) => ({
  /** Admin: the club's invites, used or not (Needs you counts the unused ones). */
  listInvites: (clubId: string) =>
    call('GET', API_PATHS.invites, clubParams(clubId), z.array(InviteSchema)),
  createInvite: async (clubId: string, request: InviteCreate) =>
    call(
      'POST',
      API_PATHS.invites,
      clubParams(clubId),
      InviteSchema,
      InviteCreateSchema.parse(request),
    ),
  /** Admin: revokes an invite; its QR code and link no longer let anyone join. */
  revokeInvite: (clubId: string, inviteId: string) =>
    call('DELETE', API_PATHS.invite, { clubId, inviteId }, z.undefined()),
});

/** A club's properties and stands. */
export const propertyStandRoutes = (call: ApiCall) => ({
  listProperties: (clubId: string) =>
    call('GET', API_PATHS.properties, clubParams(clubId), z.array(PropertySchema)),
  /** Admin: adds a property (its line checked by the shared rule first). */
  createProperty: async (clubId: string, property: PropertyCreate) =>
    call(
      'POST',
      API_PATHS.properties,
      clubParams(clubId),
      PropertySchema,
      PropertyCreateSchema.parse(property),
    ),
  /** Admin: renames a property, redraws its line or types its deeded acreage. */
  updateProperty: async (clubId: string, id: string, patch: PropertyUpdate) =>
    call(
      'PATCH',
      API_PATHS.property,
      { clubId, id },
      PropertySchema,
      PropertyUpdateSchema.parse(patch),
    ),
  /** Admin: removes a property. */
  deleteProperty: (clubId: string, id: string) =>
    call('DELETE', API_PATHS.property, { clubId, id }, z.undefined()),
  listStands: (clubId: string) =>
    call('GET', API_PATHS.stands, clubParams(clubId), z.array(StandSchema)),
  /** Admin: places a stand (the server assigns its id and radio id). */
  createStand: async (clubId: string, stand: StandCreate) =>
    call('POST', API_PATHS.stands, clubParams(clubId), StandSchema, StandCreateSchema.parse(stand)),
  /** Admin: moves, renames or retypes a stand. */
  updateStand: async (clubId: string, id: string, patch: StandUpdate) =>
    call('PATCH', API_PATHS.stand, { clubId, id }, StandSchema, StandUpdateSchema.parse(patch)),
  /** Admin: removes a stand. */
  deleteStand: (clubId: string, id: string) =>
    call('DELETE', API_PATHS.stand, { clubId, id }, z.undefined()),
});

/** A club's zones and harvests. */
export const zoneHarvestRoutes = (call: ApiCall) => ({
  listZones: (clubId: string) =>
    call('GET', API_PATHS.zones, clubParams(clubId), z.array(ZoneSchema)),
  /** Admin: adds a zone (its shape checked by the shared rule first). */
  createZone: async (clubId: string, zone: ZoneCreate) =>
    call('POST', API_PATHS.zones, clubParams(clubId), ZoneSchema, ZoneCreateSchema.parse(zone)),
  /** Admin: renames a zone or redraws it. */
  updateZone: async (clubId: string, id: string, patch: ZoneUpdate) =>
    call('PATCH', API_PATHS.zone, { clubId, id }, ZoneSchema, ZoneUpdateSchema.parse(patch)),
  /** Admin: removes a zone. */
  deleteZone: (clubId: string, id: string) =>
    call('DELETE', API_PATHS.zone, { clubId, id }, z.undefined()),
  /** The club's harvests the caller may see (their own, plus everyone's shared ones). */
  listHarvests: (clubId: string) =>
    call('GET', API_PATHS.harvests, clubParams(clubId), z.array(HarvestSchema)),
  /**
   * Shares the caller's harvest with the club (the web's Harvests page and its CSV list it).
   * With the phone's `id` a create sent again returns the harvest as saved, never a second one.
   * Dated by the caller's clock, with the shared allowance for a phone's clock running ahead.
   */
  createHarvest: async (clubId: string, harvest: HarvestCreate) =>
    call(
      'POST',
      API_PATHS.harvests,
      clubParams(clubId),
      HarvestSchema,
      harvestCreateSchemaAt(new Date()).parse(harvest),
    ),
  /** The caller edits, shares or withdraws their own harvest. */
  updateHarvest: async (clubId: string, id: string, patch: HarvestUpdate) =>
    call(
      'PATCH',
      API_PATHS.harvest,
      { clubId, id },
      HarvestSchema,
      harvestUpdateSchemaAt(new Date()).parse(patch),
    ),
});
