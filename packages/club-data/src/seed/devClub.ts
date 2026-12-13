/**
 * Dev-only test club for UI work ("UAT Test Club"): one admin, an entitlement 90 days
 * out, one property, one zone and three stands. Idempotent: running it again
 * updates the same club and adds only what is missing. Uses the repository functions
 * (no raw items), as the service.
 */
import {
  emailStandInName,
  ENTITLEMENT_GRACE_DAYS,
  initialsFor,
  type Polygon,
  type StandType,
} from '@huntclub/shared';
import { SERVICE, userActor } from '../actor';
import { CLUB_STANDARD_PLAN_ID } from '../plans';
import type { ClubData } from '../index';

/** What the seed creates. Coordinates: a small property in central Illinois. */
export const UAT_CLUB = {
  name: 'UAT Test Club',
  /** Days of club features from the day the seed runs. */
  featureDays: 90,
  plan: CLUB_STANDARD_PLAN_ID,
  boundary: {
    type: 'Polygon',
    coordinates: [
      [
        [-89.65, 40.1],
        [-89.63, 40.1],
        [-89.63, 40.115],
        [-89.65, 40.115],
        [-89.65, 40.1],
      ],
    ],
  } satisfies Polygon,
  /** The property's north part: the first two stands stand in it, the third south of it. */
  zone: {
    name: 'North Timber',
    boundary: {
      type: 'Polygon',
      coordinates: [
        [
          [-89.65, 40.107],
          [-89.63, 40.107],
          [-89.63, 40.115],
          [-89.65, 40.115],
          [-89.65, 40.107],
        ],
      ],
    } satisfies Polygon,
  },
  stands: [
    { name: 'Creek Bottom', type: 'tree_stand', lat: 40.112, lon: -89.645 },
    { name: 'Ridge Ladder', type: 'ladder', lat: 40.109, lon: -89.638 },
    { name: 'South Field Blind', type: 'ground_blind', lat: 40.103, lon: -89.634 },
  ] satisfies { name: string; type: StandType; lat: number; lon: number }[],
};

export interface DevSeedInput {
  /** The admin's Cognito `sub`. */
  adminSub: string;
  /** The admin's email: only seeds their display name and initials (no email is stored). */
  email: string;
  now?: Date;
}

export interface DevSeedResult {
  clubId: string;
  created: boolean;
  featuresUntil: string | undefined;
}

/**
 * Display name and initials from an email, by the shared stand-in rule (emailStandInName):
 * the local part as typed ("jonesjaycob.uitest@x" → "jonesjaycob.uitest", "JU"), never a
 * made-up name. Every stand-in is one isEmailStandInName knows, so the admin is asked for
 * their real name on the web (My club).
 */
export function profileFromEmail(email: string) {
  const displayName = emailStandInName(email);
  return { displayName, initials: initialsFor(displayName) };
}

/** Its one property, named after the club (as the properties migration names a first one). */
async function seedProperty(data: ClubData, clubId: string): Promise<void> {
  const [property] = await data.listProperties(SERVICE, clubId);
  if (property)
    await data.updateProperty(SERVICE, clubId, property.id, { boundary: UAT_CLUB.boundary });
  else
    await data.createProperty(SERVICE, clubId, {
      name: UAT_CLUB.name,
      boundary: UAT_CLUB.boundary,
    });
}

/** The zone and the stands, each made once (a second seed leaves them as they are). */
async function seedZoneAndStands(data: ClubData, clubId: string): Promise<void> {
  const zones = await data.listZones(SERVICE, clubId);
  if (!zones.some((z) => z.name === UAT_CLUB.zone.name)) {
    await data.createZone(SERVICE, clubId, UAT_CLUB.zone);
  }
  // A stand's zone is where it stands (placeAt): the first two are in North Timber.
  const standNames = new Set((await data.listStands(SERVICE, clubId)).map((s) => s.name));
  for (const stand of UAT_CLUB.stands) {
    if (standNames.has(stand.name)) continue;
    await data.createStand(SERVICE, clubId, stand);
  }
}

export async function seedDevClub(data: ClubData, input: DevSeedInput): Promise<DevSeedResult> {
  const now = input.now ?? new Date();
  await data.seedPlans(SERVICE);

  const mine = await data.listMyClubs(userActor(input.adminSub));
  const existing = mine.find((m) => m.club.name === UAT_CLUB.name && m.membership.role === 'admin');
  const clubId =
    existing?.club.id ??
    (
      await data.createClub(SERVICE, {
        club: { name: UAT_CLUB.name },
        admin: { userId: input.adminSub, ...profileFromEmail(input.email) },
      })
    ).id;
  await seedProperty(data, clubId);

  // featuresUntil = paidThrough + grace (entitlementFor), so pay through 90 days minus grace.
  const paid = new Date(now);
  paid.setUTCDate(paid.getUTCDate() + UAT_CLUB.featureDays - ENTITLEMENT_GRACE_DAYS);
  const paidThrough = paid.toISOString();
  await data.applyStripeEvent(SERVICE, {
    eventId: `evt_uat_seed_${now.getTime()}`,
    clubId,
    stripeCustomerId: `cus_uat_${clubId}`,
    stripeSubscriptionId: `sub_uat_${clubId}`,
    planId: UAT_CLUB.plan,
    status: 'active',
    paidThrough,
  });

  await seedZoneAndStands(data, clubId);

  const { featuresUntil } = await data.getEntitlement(SERVICE, clubId);
  return { clubId, created: !existing, featuresUntil };
}
