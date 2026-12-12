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
import { LORA_REGION_CODES } from './loraRegions';
import { z } from 'zod';
import {
  CLUB_NAME_MAX,
  OVERDUE_GRACE_MAX_MINUTES,
  PLACE_NAME_MAX,
  PROPERTY_ACRES_MAX,
} from './limits';
import {
  DATE_PROBLEMS,
  HARVEST_CLOCK_SKEW_MS,
  isGuestPassEndInReach,
  isInviteExpiryInReach,
  isNotFuture,
} from './dateBounds';
import { zoneShapeSchema, propertyLineSchema } from './propertyLine';
import {
  displayNameSchema,
  initialsSchema,
  storedDisplayNameSchema,
  storedInitialsSchema,
} from './names';
import { derivedMeshIdSchema } from './meshIds';
import { BILLING_INTERVALS } from './pricing';
import { DEFAULT_LOCATION_POLICY } from './enums';
import {
  HarvestSexSchema,
  InviteRoleSchema,
  LocationPolicySchema,
  MemberRoleSchema,
  StandTypeSchema,
  SubscriptionSourceSchema,
  SubscriptionStatusSchema,
} from './enumSchemas';
import {
  LAT_LON_PAIR_MESSAGE,
  channelKeySchema,
  hasLatLonPair,
  idSchema,
  inviteTokenSchema,
  latitudeSchema,
  longitudeSchema,
  meshIdSchema,
  notesSchema,
  planIdSchema,
  polygonSchema,
  regionSchema,
  singleLineText,
  SPECIES_MAX,
  speciesSchema,
  storedNotesSchema,
  stripeEventIdSchema,
  timestampSchema,
  trimmedText,
  uint32Schema,
  userIdSchema,
} from './fields';

const timestamps = { createdAt: timestampSchema, updatedAt: timestampSchema };

/** How stored names and notes are read: trimmed and capped, nothing more (see the header). */
const storedText = {
  club: { name: trimmedText(CLUB_NAME_MAX) },
  place: { name: trimmedText(PLACE_NAME_MAX), notes: storedNotesSchema.optional() },
  harvest: { species: trimmedText(SPECIES_MAX), notes: storedNotesSchema.optional() },
};

// Plans ------------------------------------------------------------------------

export const billingIntervalSchema = z.enum(BILLING_INTERVALS);

export const PlanSchema = z.object({
  id: planIdSchema,
  name: trimmedText(60),
  /** Maximum admins + members (guests don't count). Absent = unlimited. */
  memberLimit: z.number().int().positive().optional(),
  /** Price per billing interval, in USD cents (CLUB_PRICING). Absent on plans stored before pricing. */
  prices: z.partialRecord(billingIntervalSchema, z.number().int().positive()).optional(),
  active: z.boolean(),
  ...timestamps,
});
export type Plan = z.infer<typeof PlanSchema>;
export const PlanPutSchema = PlanSchema.omit({ createdAt: true, updatedAt: true }).strict();
export type PlanPut = z.input<typeof PlanPutSchema>;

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
});
export type ClubCreate = z.input<typeof ClubCreateSchema>;

/**
 * Admin: the club's name, region or overdue grace (PATCH /clubs/:clubId). `boundary` is what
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
const guestPassInReach = <K extends string>(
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

// Subscriptions and Stripe events --------------------------------------------------

/** Stripe's cancellation_details.reason values (an unknown one is left out). */
export const STRIPE_CANCEL_REASONS = [
  'cancellation_requested',
  'payment_disputed',
  'payment_failed',
] as const;

/** A Stripe subscription's own ids: every Stripe subscription has them; a complimentary plan none. */
const stripeIds = {
  stripeCustomerId: z.string().min(1).max(255),
  stripeSubscriptionId: z.string().min(1).max(255),
};

const subscriptionFields = {
  clubId: idSchema,
  planId: planIdSchema,
  status: SubscriptionStatusSchema,
  paidThrough: timestampSchema.optional(),
  /** How often it bills (the Stripe price's interval). Absent on records synced before. */
  interval: billingIntervalSchema.optional(),
  /** Set to end at paidThrough instead of renewing (canceled in the portal). */
  cancelAtPeriodEnd: z.boolean().optional(),
  /**
   * Stripe's livemode: false for a test-mode subscription (an internal club, never counted in
   * metrics: club-data isInternalClub). Absent on records synced before.
   */
  livemode: z.boolean().optional(),
  // Lifecycle (product order item 4), from Stripe; only the webhook writes them. Absent on
  // records synced before, until the backfill (infra/README.md) fills them.
  /** When its free trial began (Stripe's trial_start). */
  trialStartedAt: timestampSchema.optional(),
  /** When its free trial ends or ended (Stripe's trial_end). */
  trialEndsAt: timestampSchema.optional(),
  /** When it was canceled (Stripe's canceled_at: asked for, or ended by Stripe). */
  canceledAt: timestampSchema.optional(),
  /** Stripe's cancellation_details.reason, where Stripe gives one. */
  cancelReason: z.enum(STRIPE_CANCEL_REASONS).optional(),
};

/**
 * A club's plan as admins read it: a Stripe subscription, or a complimentary plan (`source` comp,
 * product order item 9) an operator granted, with no Stripe ids, no interval and no payments:
 * club_standard, active, paid through the grant's last day, then canceled by the comp-plans
 * sweep, so the entitlement and its lapse are a Stripe plan's.
 */
export const SubscriptionSchema = z.object({
  ...subscriptionFields,
  stripeCustomerId: stripeIds.stripeCustomerId.optional(),
  stripeSubscriptionId: stripeIds.stripeSubscriptionId.optional(),
  /** Where the plan comes from (absent: Stripe). */
  source: SubscriptionSourceSchema.optional(),
  /** Its first successful payment (an invoice paid with money): set once, never moved. */
  firstPaidAt: timestampSchema.optional(),
  ...timestamps,
});
export type Subscription = z.infer<typeof SubscriptionSchema>;

/** One Stripe subscription as the webhook stores it: its ids always there. */
export const StripeSubscriptionSchema = SubscriptionSchema.extend(stripeIds);
export type StripeSubscription = z.infer<typeof StripeSubscriptionSchema>;

/**
 * The invoice a Stripe event is about (invoice.paid with money taken, invoice.payment_failed).
 * `renewal`: Stripe billed it for a new period (billing_reason subscription_cycle).
 */
export const StripePaymentSchema = z.strictObject({
  invoiceId: z.string().min(1).max(255),
  outcome: z.enum(['paid', 'failed']),
  /** When it was paid, or when the failed attempt was reported. */
  at: timestampSchema,
  renewal: z.boolean(),
  /** Stripe's attempt_count: which try at the invoice this was. */
  attempt: z.number().int().min(0),
});
export type StripePayment = z.infer<typeof StripePaymentSchema>;

/**
 * One verified Stripe webhook event, reduced to the subscription it syncs, and the payment it
 * reports, if any (firstPaidAt comes from the first paid one, in club-data).
 */
export const StripeEventApplySchema = z.strictObject({
  eventId: stripeEventIdSchema,
  ...stripeIds,
  ...subscriptionFields,
  payment: StripePaymentSchema.optional(),
});
export type StripeEventApply = z.input<typeof StripeEventApplySchema>;

export const StripeEventSchema = z.object({
  eventId: stripeEventIdSchema,
  processedAt: timestampSchema,
});
export type StripeEvent = z.infer<typeof StripeEventSchema>;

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

// Places: properties, zones and stands -------------------------------------------------------

const placeFields = {
  name: singleLineText(PLACE_NAME_MAX),
  notes: notesSchema.optional(),
  active: z.boolean(),
};
/** Server-owned fields of properties, stands and zones. meshId and clubId never change. */
const placeIdentity = { id: idSchema, clubId: idSchema, meshId: meshIdSchema };
/**
 * A new place made on a phone (offline or not) proposes the id the phone already gave it (its
 * UUID) and the mesh id it already used on the radio (derivedMeshId). The club API keeps the id,
 * and a create sent again with it (a lost response, a retry) returns the place as saved instead
 * of saving it twice (club-data places.ts createOnce); it keeps the mesh id unless another place
 * claimed it first. Create only; the web admin sends neither and the club API makes them.
 */
const proposedPlace = { id: idSchema.optional(), meshId: derivedMeshIdSchema.optional() };

// Properties: the club's pieces of ground (properties.ts has their rules) ----------------------

const propertyEditable = {
  name: placeFields.name,
  active: placeFields.active,
  boundary: polygonSchema,
  /** The deeded acreage the admin typed; absent = the drawn line's (propertyAcres). */
  acreage: z.number().min(0).optional(),
};
/**
 * What a client may send for a property: its line must pass the shared rule (propertyLine.ts),
 * and a typed acreage is at most PROPERTY_ACRES_MAX (stored ones are read as they are).
 */
const propertyInput = {
  ...propertyEditable,
  boundary: propertyLineSchema,
  acreage: z.number().min(0).max(PROPERTY_ACRES_MAX).optional(),
};

export const PropertySchema = z.object({
  ...placeIdentity,
  ...propertyEditable,
  name: storedText.place.name,
  ...timestamps,
});
export type Property = z.infer<typeof PropertySchema>;
export const PropertyCreateSchema = z.strictObject({
  ...propertyInput,
  active: placeFields.active.default(true),
  ...proposedPlace,
});
export type PropertyCreate = z.input<typeof PropertyCreateSchema>;
/** A rename, a redrawn line or a typed acreage; `acreage: null` goes back to the line's acres. */
export const PropertyUpdateSchema = z
  .strictObject({ ...propertyInput, acreage: propertyInput.acreage.unwrap().nullable() })
  .partial();
export type PropertyUpdate = z.input<typeof PropertyUpdateSchema>;

// Zones and stands --------------------------------------------------------------------------

/**
 * A zone (docs/SPEC.md "Properties, zones and location privacy"; were areas: the same items and
 * mesh ids): a named part of one property. `propertyId` is absent only on an area from before
 * zones in a club with no property line yet ("Not on a property yet").
 */
const zoneEditable = { ...placeFields, boundary: polygonSchema, propertyId: idSchema.optional() };
/**
 * What a client may send for a zone: its shape must pass the shared shape rule (propertyLine.ts);
 * the club API checks the rest of zoneProblem (zones.ts) against its property and neighbours. A
 * zone sent without `propertyId` (an app from before zones) gets the property it lies in.
 */
const zoneInput = { ...zoneEditable, boundary: zoneShapeSchema };

export const ZoneSchema = z.object({
  ...placeIdentity,
  ...zoneEditable,
  ...storedText.place,
  ...timestamps,
});
export type Zone = z.infer<typeof ZoneSchema>;
export const ZoneCreateSchema = z.strictObject({
  ...zoneInput,
  active: placeFields.active.default(true),
  ...proposedPlace,
});
export type ZoneCreate = z.input<typeof ZoneCreateSchema>;
export const ZoneUpdateSchema = z.strictObject(zoneInput).partial();
export type ZoneUpdate = z.input<typeof ZoneUpdateSchema>;

const standEditable = {
  ...placeFields,
  type: StandTypeSchema,
  lat: latitudeSchema,
  lon: longitudeSchema,
};
/**
 * A stand's zone is where it stands (`placeAt`), never stored. App versions from before zones
 * send and read it as `areaId`: the club API takes it and drops it, and fills it in on reads
 * from `placeAt`, until the oldest supported app reads zones.
 */
const oldAppStandZone = { areaId: idSchema.optional() };

export const StandSchema = z.object({
  ...placeIdentity,
  ...standEditable,
  ...storedText.place,
  ...oldAppStandZone,
  ...timestamps,
});
export type Stand = z.infer<typeof StandSchema>;
export const StandCreateSchema = z.strictObject({
  ...standEditable,
  ...oldAppStandZone,
  active: placeFields.active.default(true),
  ...proposedPlace,
});
export type StandCreate = z.input<typeof StandCreateSchema>;
export const StandUpdateSchema = z.strictObject({ ...standEditable, ...oldAppStandZone }).partial();
export type StandUpdate = z.input<typeof StandUpdateSchema>;

// Harvests (only the ones a member shared with the club are stored) --------------------

const harvestEditable = {
  species: speciesSchema,
  sex: HarvestSexSchema,
  lat: latitudeSchema.optional(),
  lon: longitudeSchema.optional(),
  standId: idSchema.optional(),
  /** The zone's id (its stored and API name from when zones were areas). */
  areaId: idSchema.optional(),
  notes: notesSchema.optional(),
  /** Lets the hunter withdraw a share without deleting the record. */
  shared: z.boolean(),
  harvestedAt: timestampSchema,
};

export const HarvestSchema = z
  .object({
    id: idSchema,
    clubId: idSchema,
    userId: userIdSchema,
    ...harvestEditable,
    ...storedText.harvest,
    ...timestamps,
  })
  .refine(hasLatLonPair, LAT_LON_PAIR_MESSAGE);
export type Harvest = z.infer<typeof HarvestSchema>;
export const HarvestCreateSchema = z
  .strictObject({
    /**
     * The harvest's id on the hunter's phone (its UUID), which the club API keeps, so an upload
     * sent again (a lost response, a retry) returns the harvest as saved instead of saving it
     * twice (club-data harvests.ts, createOnce). The web sends none and the club API makes one.
     */
    id: idSchema.optional(),
    ...harvestEditable,
    sex: harvestEditable.sex.default('unknown'),
    shared: harvestEditable.shared.default(true),
  })
  .refine(hasLatLonPair, LAT_LON_PAIR_MESSAGE);
export type HarvestCreate = z.input<typeof HarvestCreateSchema>;
export const HarvestUpdateSchema = z
  .strictObject(harvestEditable)
  .partial()
  .refine(hasLatLonPair, LAT_LON_PAIR_MESSAGE);
export type HarvestUpdate = z.input<typeof HarvestUpdateSchema>;

/** A harvest date sent is not ahead of `now` (beyond HARVEST_CLOCK_SKEW_MS, dateBounds.ts). */
const harvestedBy = (now: Date) => (h: { harvestedAt?: string | undefined }) =>
  h.harvestedAt === undefined || isNotFuture(h.harvestedAt, now, HARVEST_CLOCK_SKEW_MS);
const HARVEST_AHEAD = { message: DATE_PROBLEMS.harvestAhead, path: ['harvestedAt'] };

/** HarvestCreateSchema as of `now` (the caller's clock): the harvest is not dated ahead. */
export const harvestCreateSchemaAt = (now: Date) =>
  HarvestCreateSchema.refine(harvestedBy(now), HARVEST_AHEAD);
/** HarvestUpdateSchema as of `now` (the caller's clock): a new date is not ahead. */
export const harvestUpdateSchemaAt = (now: Date) =>
  HarvestUpdateSchema.refine(harvestedBy(now), HARVEST_AHEAD);

// Map packs (written by the map-pack Lambda) -------------------------------------------

const zoomSchema = z.number().int().min(0).max(22);

/** [west, south, east, north] in degrees. */
export const boundsSchema = z
  .tuple([longitudeSchema, latitudeSchema, longitudeSchema, latitudeSchema])
  .refine(([, south, , north]) => south < north, { message: 'south must be below north' });

/** What a pack covers; fixed when its build starts. */
const mapPackFields = {
  bounds: boundsSchema,
  minZoom: zoomSchema,
  maxZoom: zoomSchema,
  /** Tile source id (BASEMAPS[...].source). */
  source: z.string().min(1).max(200),
};
/** Filled in when the build finishes. */
const mapPackReadyFields = {
  sizeBytes: z.number().int().min(0),
  builtAt: timestampSchema,
  /**
   * The pack's extracts of our hosted archives (hostedArchivePackKey), in bytes: the contours
   * and public land. Each is absent where its archive does not reach the property yet, and on
   * packs built before it.
   */
  contoursBytes: z.number().int().min(0).optional(),
  publicLandBytes: z.number().int().min(0).optional(),
};
/** Longest failure reason stored on a pack (a short sentence, never a stack trace). */
export const MAP_PACK_REASON_MAX = 200;
export const zoomRangeOrdered = (p: { minZoom: number; maxZoom: number }) => p.minZoom <= p.maxZoom;
export const ZOOM_RANGE_ORDERED = { message: 'minZoom must not exceed maxZoom', path: ['minZoom'] };

const mapPackEntity = {
  id: idSchema,
  clubId: idSchema,
  /** The property it covers (its bounds are that property's). Absent only on packs from before properties, until the club's properties migration gives them its first. */
  propertyId: idSchema.optional(),
  ...mapPackFields,
  /** packs/<clubId>/<id>.pmtiles (mapPackKey); served once the pack is ready. */
  s3Key: z.string().min(1).max(1024),
  ...timestamps,
};

/**
 * A club map pack: `building` while the builder runs (it expires if the builder dies),
 * then `ready` (downloadable) or `failed` (with a short reason).
 */
export const MapPackSchema = z
  .discriminatedUnion('status', [
    z.object({ ...mapPackEntity, status: z.literal('building'), expiresAt: timestampSchema }),
    z.object({ ...mapPackEntity, status: z.literal('ready'), ...mapPackReadyFields }),
    z.object({
      ...mapPackEntity,
      status: z.literal('failed'),
      reason: z.string().min(1).max(MAP_PACK_REASON_MAX),
    }),
  ])
  .refine(zoomRangeOrdered, ZOOM_RANGE_ORDERED);
export type MapPack = z.infer<typeof MapPackSchema>;
export type MapPackStatus = MapPack['status'];

/** Starting a build (the API, for an admin): what the pack will cover, and of which property. */
export const MapPackStartSchema = z
  .strictObject({ ...mapPackFields, propertyId: idSchema })
  .refine(zoomRangeOrdered, ZOOM_RANGE_ORDERED);
export type MapPackStart = z.input<typeof MapPackStartSchema>;

/** Finishing a build (the builder Lambda). */
export const MapPackReadySchema = z.strictObject(mapPackReadyFields);
export type MapPackReady = z.input<typeof MapPackReadySchema>;
