// Input rules: guest pass ends, and one outline per shape.

import {
  ClubUpdateSchema,
  inviteCreateSchemaAt,
  InviteSchema,
  memberAccessUpdateSchemaAt,
  memberAddSchemaAt,
  MemberSchema,
  PropertyCreateSchema,
  PropertySchema,
  PropertyUpdateSchema,
  ZoneCreateSchema,
  ZoneSchema,
  ZoneUpdateSchema,
} from '../../club/club';
import {
  CLOCK_SKEW_MS,
  DATE_PROBLEMS,
  GUEST_PASS_DAYS_MAX,
  isGuestPassEndInReach,
} from '../../dateBounds';
import { polygonRings } from '../../tiles/maps';
import {
  ONE_OUTLINE,
  propertyLinePolygon,
  ringAcres,
  ringCorners,
  shapeAcres,
} from '../propertyLine';
import { sampleClubRecords } from '../../sample';
import { NOT_ONE_OUTLINE_SHAPES, TEST_SQUARE } from '../../testing';
import { DAY_MS } from '../../time';

import { at, now, problem } from '../../testing/inputRulesFixtures';

const guestInvite = (memberExpiresAt: string) =>
  problem(inviteCreateSchemaAt(now), {
    role: 'guest',
    expiresAt: at(DAY_MS),
    memberExpiresAt,
  });

const userId = '00000000-0000-4000-8000-0000000000aa';

const latest = GUEST_PASS_DAYS_MAX * DAY_MS + CLOCK_SKEW_MS;

describe('guest pass ends', () => {
  it('may end up to a year ahead, and no later, on a guest invite', () => {
    expect(GUEST_PASS_DAYS_MAX).toBe(366);
    expect(guestInvite(at(DAY_MS))).toBeNull();
    // The web admin's clock may run a little ahead of the club API's.
    expect(guestInvite(at(latest))).toBeNull();
    expect(guestInvite(at(latest + 1))).toBe(DATE_PROBLEMS.guestPassTooLong);
    expect(guestInvite('9999-12-31T00:00:00.000Z')).toBe(DATE_PROBLEMS.guestPassTooLong);
    expect(isGuestPassEndInReach(at(GUEST_PASS_DAYS_MAX * DAY_MS), now)).toBe(true);
  });

  it('may end up to a year ahead when an admin sets access or adds a guest', () => {
    const access = (ms: number) =>
      problem(memberAccessUpdateSchemaAt(now), { role: 'guest', expiresAt: at(ms) });
    expect(access(latest)).toBeNull();
    expect(access(latest + 1)).toBe(DATE_PROBLEMS.guestPassTooLong);
    // A member, who never expires, has no end to check.
    expect(problem(memberAccessUpdateSchemaAt(now), { role: 'member' })).toBeNull();
    const add = (ms: number) =>
      problem(memberAddSchemaAt(now), {
        userId,
        displayName: 'Cal Reed',
        initials: 'CR',
        role: 'guest',
        expiresAt: at(ms),
      });
    expect(add(latest)).toBeNull();
    expect(add(latest + 1)).toBe(DATE_PROBLEMS.guestPassTooLong);
  });

  it('says the rule in its own words, never the date sent', () => {
    expect(DATE_PROBLEMS.guestPassTooLong).toContain(String(GUEST_PASS_DAYS_MAX));
    expect(DATE_PROBLEMS.guestPassTooLong).not.toMatch(/9999/);
  });
});

describe('guest pass ends', () => {
  it('reads a stored guest pass that ends further ahead as it is', () => {
    const far = '2099-01-01T00:00:00.000Z';
    const { club } = sampleClubRecords();
    const stamp = { createdAt: at(0), updatedAt: at(0) };
    const member = {
      clubId: club.id,
      userId,
      displayName: 'Cal Reed',
      initials: 'CR',
      role: 'guest',
      expiresAt: far,
      ...stamp,
    };
    expect(MemberSchema.parse(member).expiresAt).toBe(far);
    const invite = {
      id: crypto.randomUUID(),
      clubId: club.id,
      token: 'a'.repeat(64),
      role: 'guest',
      memberExpiresAt: far,
      expiresAt: at(DAY_MS),
      uses: 0,
      ...stamp,
    };
    expect(InviteSchema.parse(invite).memberExpiresAt).toBe(far);
  });
});

const { properties: propertiesOneOutline, zones: zonesOneOutline } = sampleClubRecords();

const square = propertyLinePolygon(TEST_SQUARE);

describe('one outline per shape', () => {
  it.each(NOT_ONE_OUTLINE_SHAPES.map((shape) => [shape.type, shape] as const))(
    'refuses a %s with a hole or a second part on every create and update',
    (_type, boundary) => {
      expect(problem(ClubUpdateSchema, { boundary })).toBe(ONE_OUTLINE.problem);
      expect(problem(PropertyCreateSchema, { name: 'Home Farm', boundary })).toBe(
        ONE_OUTLINE.problem,
      );
      expect(problem(PropertyUpdateSchema, { boundary })).toBe(ONE_OUTLINE.problem);
      expect(problem(ZoneCreateSchema, { name: 'North 40', boundary })).toBe(ONE_OUTLINE.problem);
      expect(problem(ZoneUpdateSchema, { boundary })).toBe(ONE_OUTLINE.problem);
    },
  );

  it('takes one outline, as a Polygon or a MultiPolygon of one part', () => {
    expect(problem(PropertyUpdateSchema, { boundary: square })).toBeNull();
    expect(
      problem(ZoneUpdateSchema, {
        boundary: { type: 'MultiPolygon', coordinates: [square.coordinates] },
      }),
    ).toBeNull();
  });

  it('still checks the one outline for crossing sides', () => {
    const bowTie = propertyLinePolygon([
      TEST_SQUARE[0]!,
      TEST_SQUARE[2]!,
      TEST_SQUARE[1]!,
      TEST_SQUARE[3]!,
    ]);
    expect(problem(ZoneUpdateSchema, { boundary: bowTie })).not.toBeNull();
    expect(problem(ZoneUpdateSchema, { boundary: bowTie })).not.toBe(ONE_OUTLINE.problem);
  });

  it('never repeats the coordinates sent', () => {
    expect(ONE_OUTLINE.problem).not.toMatch(/\d/);
  });
});

describe('one outline per shape', () => {
  it.each(NOT_ONE_OUTLINE_SHAPES.map((shape) => [shape.type, shape] as const))(
    'still reads a stored %s with a hole or a second part, and measures its acres',
    (_type, boundary) => {
      expect(PropertySchema.parse({ ...propertiesOneOutline[0]!, boundary }).boundary).toEqual(
        boundary,
      );
      expect(ZoneSchema.parse({ ...zonesOneOutline[0]!, boundary }).boundary).toEqual(boundary);
      // The acres of every outer ring (a hole is not taken away; parts add up).
      const outer =
        boundary.type === 'Polygon'
          ? [boundary.coordinates[0]!]
          : boundary.coordinates.map((p) => p[0]!);
      const acres = outer.reduce((sum, ring) => sum + ringAcres(ringCorners(ring)), 0);
      expect(shapeAcres(boundary)).toBeCloseTo(acres, 6);
      expect(shapeAcres(boundary)).toBeGreaterThan(0);
      expect(polygonRings(boundary).length).toBeGreaterThan(1);
    },
  );
});
