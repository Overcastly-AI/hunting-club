// Club cloud entities (docs/SPEC.md, "Cloud data") as zod schemas.
//
// For each entity: the stored shape (`XSchema`, what the API returns) and the
// inputs clients may send (`XCreateSchema`, `XUpdateSchema`). Inputs are strict, so a
// client can never set server-owned fields (counted mesh ids, club ids, timestamps, counters);
// a new place may only propose its own id (a UUID, its idempotency key) and a derived mesh id
// (meshIds.ts). Field groups are plain objects spread into each schema, so every rule
// is written once. Names and notes are held to the input rules (singleLineText, notesSchema)
// on the way in only: stored ones are read with the lenient rules (storedText), so data saved
// before a rule still loads.
//
// Each input has one named type, `XCreate`/`XUpdate` (z.input: what a caller may send, defaults
// left out). club-data's repositories take these named input types and validate() each one
// inside, which yields the schema's output (defaults filled in, names normalized): defense in
// depth for callers other than the club API, which parses every body first.

import { LORA_REGION_CODES } from '../loraRegions';
import { z } from 'zod';
import { CLUB_NAME_MAX, OVERDUE_GRACE_MAX_MINUTES } from '../limits';
import { propertyLineSchema } from '../map/propertyLine';
import { DEFAULT_LOCATION_POLICY } from '../enums';
import { LocationPolicySchema } from '../enumSchemas';
import {
  channelKeySchema,
  idSchema,
  polygonSchema,
  regionSchema,
  singleLineText,
  timeZoneSchema,
  userIdSchema,
} from '../fields';

import { storedText, timestamps } from './clubRecord';

export * from './clubBilling';
export {
  isActiveMembership,
  type Member,
  type MemberAccessUpdate,
  MemberAccessUpdateSchema,
  memberAccessUpdateSchemaAt,
  type MemberAdd,
  MemberAddSchema,
  memberAddSchemaAt,
  type MemberJoin,
  MemberJoinSchema,
  type MemberProfileUpdate,
  MemberProfileUpdateSchema,
  type MemberRedeem,
  MemberRedeemSchema,
  MemberSchema,
  parseMemberProfile,
} from './clubMembers';
export * from './clubInvites';
export * from './clubPlaces';
export * from './clubMapPacks';

// Clubs ------------------------------------------------------------------------

const clubEditable = {
  name: singleLineText(CLUB_NAME_MAX),
  /** One of the regions a club can pick (loraRegions.ts): a typo never reaches the radios. */
  region: regionSchema.refine((code) => LORA_REGION_CODES.includes(code)),
  overdueGraceMinutes: z.number().int().min(0).max(OVERDUE_GRACE_MAX_MINUTES),
  /**
   * What a checked-in hunter shares (locationPrivacy.ts). Admins only (authz setLocationPolicy);
   * Zone only only once every member's app knows it (membersBehindForZoneOnly).
   */
  locationPolicy: LocationPolicySchema,
  /**
   * The IANA time zone the club's days are counted in (clubTimeZone): harvest days, seasons and
   * weekly counts, wherever the admin reading them is. Admins set it (Club settings).
   */
  timeZone: timeZoneSchema,
};

/**
 * A club as the API returns it. Its ground is its properties (PropertySchema); `acreage` and
 * `boundary` are worked out from them on every read, never stored with the club: the sum of
 * their acres (clubAcres), and the first property's line for app versions from before
 * properties (Milestone 15), which read `club.boundary`.
 */
export const ClubSchema = z.object({
  id: idSchema,
  ...clubEditable,
  // As stored: a club saved before the region list keeps its code until an admin picks one.
  region: regionSchema,
  ...storedText.club,
  // Clubs stored before Milestone 17 have none: they share exact locations, as they did
  // (clubLocationPolicy).
  locationPolicy: clubEditable.locationPolicy.optional(),
  // Clubs stored before club time zones have none: the reader's own zone (clubTimeZone).
  timeZone: clubEditable.timeZone.optional(),
  acreage: z.number().min(0).optional(),
  boundary: polygonSchema.optional(),
  createdBy: userIdSchema.optional(),
  ...timestamps,
});

export type Club = z.infer<typeof ClubSchema>;

/** A club's location policy: Exact location unless its admin chose Zone only. */
export const clubLocationPolicy = (club: Pick<Club, 'locationPolicy'>) =>
  club.locationPolicy ?? DEFAULT_LOCATION_POLICY;

/** Provisioning Lambda input: a new club. Defaults match a typical US club. */
export const ClubCreateSchema = z.strictObject({
  ...clubEditable,
  region: clubEditable.region.default('US'),
  overdueGraceMinutes: clubEditable.overdueGraceMinutes.default(30),
  locationPolicy: clubEditable.locationPolicy.default(DEFAULT_LOCATION_POLICY),
  // The creating admin's device zone (checkClubCreate); an admin changes it in Club settings.
  timeZone: clubEditable.timeZone.optional(),
});

export type ClubCreate = z.input<typeof ClubCreateSchema>;

/**
 * Admin: the club's name, region, overdue grace or time zone (PATCH /clubs/:clubId). `boundary` is what
 * app versions from before properties send for the property line: the club API saves it as the
 * club's first property's line (or its first property), by the same rule (propertyProblem).
 */
export const ClubUpdateSchema = z
  .strictObject({ ...clubEditable, boundary: propertyLineSchema })
  .partial();

export type ClubUpdate = z.input<typeof ClubUpdateSchema>;

/**
 * Club details as Club settings saves them (web) and Edit club (app): its name, LoRa region and
 * overdue grace, all three at once. The same rules as the club's own (clubEditable), so a save
 * the club API would refuse is never sent; the app queues one offline (club/edits.ts).
 */
export const ClubDetailsSchema = z.strictObject({
  name: clubEditable.name,
  region: clubEditable.region,
  overdueGraceMinutes: clubEditable.overdueGraceMinutes,
});

export type ClubDetails = z.infer<typeof ClubDetailsSchema>;

// Club secret (radio key) --------------------------------------------------------

export const ClubSecretSchema = z.object({
  clubId: idSchema,
  /** 256-bit Meshtastic channel PSK. Never log this value. */
  channelKey: channelKeySchema,
  keyVersion: z.number().int().positive(),
  ...timestamps,
});

export type ClubSecret = z.infer<typeof ClubSecretSchema>;
