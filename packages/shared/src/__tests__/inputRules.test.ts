// The input rules on names, notes, dates and shapes: refused on the way in (create and update),
// while stored data that breaks them is still read.
import {
  ClubCreateSchema,
  ClubSchema,
  ClubUpdateSchema,
  harvestCreateSchemaAt,
  HarvestCreateSchema,
  HarvestSchema,
  harvestUpdateSchemaAt,
  inviteCreateSchemaAt,
  InviteSchema,
  memberAccessUpdateSchemaAt,
  memberAddSchemaAt,
  MemberSchema,
  PropertyCreateSchema,
  PropertySchema,
  PropertyUpdateSchema,
  StandCreateSchema,
  StandSchema,
  StandUpdateSchema,
  ZoneCreateSchema,
  ZoneSchema,
  ZoneUpdateSchema,
} from '../club';
import {
  CLOCK_SKEW_MS,
  DATE_PROBLEMS,
  GUEST_PASS_DAYS_MAX,
  HARVEST_CLOCK_SKEW_MS,
  INVITE_DAYS,
  INVITE_DAYS_MAX,
  isGuestPassEndInReach,
  isInviteExpiryInReach,
  isNotFuture,
  SEASON_BOUNDS,
} from '../dateBounds';
import { notesSchema, speciesSchema, TEXT_PROBLEMS, textProblem } from '../fields';
import { isSeason, seasonOf, seasonProblem } from '../harvestReport';
import { polygonRings } from '../maps';
import {
  ONE_OUTLINE,
  propertyLinePolygon,
  ringAcres,
  ringCorners,
  shapeAcres,
} from '../propertyLine';
import { sampleClubRecords } from '../sample';
import { NOT_ONE_LINE_NAMES, NOT_ONE_OUTLINE_SHAPES, TEST_SQUARE } from '../testing';
import { DAY_MS, MINUTE_MS } from '../time';

/** The first issue's words, or null when the schema passes `value`. */
const problem = (
  schema: { safeParse(v: unknown): { error?: { issues: { message: string }[] } } },
  value: unknown,
) => schema.safeParse(value).error?.issues[0]?.message ?? null;

const now = new Date('2026-12-11T12:00:00.000Z');
const at = (ms: number) => new Date(now.getTime() + ms).toISOString();

describe('single-line names', () => {
  const { club, properties, zones, stands } = sampleClubRecords();
  const harvest = { species: 'Deer', harvestedAt: at(-DAY_MS) };

  it.each(NOT_ONE_LINE_NAMES)(
    'refuses %j on every create and update, in the rule’s own words',
    (name) => {
      expect(problem(ClubCreateSchema, { name })).toBe(TEXT_PROBLEMS.singleLine);
      expect(problem(ClubUpdateSchema, { name })).toBe(TEXT_PROBLEMS.singleLine);
      expect(problem(PropertyUpdateSchema, { name })).toBe(TEXT_PROBLEMS.singleLine);
      expect(problem(ZoneUpdateSchema, { name })).toBe(TEXT_PROBLEMS.singleLine);
      expect(problem(StandCreateSchema, { name, type: 'tree_stand', lat: 40, lon: -90 })).toBe(
        TEXT_PROBLEMS.singleLine,
      );
      expect(problem(StandUpdateSchema, { name })).toBe(TEXT_PROBLEMS.singleLine);
      expect(problem(HarvestCreateSchema, { ...harvest, species: name })).toBe(
        TEXT_PROBLEMS.singleLine,
      );
      expect(problem(speciesSchema, name)).toBe(TEXT_PROBLEMS.singleLine);
    },
  );

  it.each(NOT_ONE_LINE_NAMES)('still reads %j where it is already stored', (name) => {
    expect(ClubSchema.parse({ ...club, name }).name).toBe(name);
    expect(PropertySchema.parse({ ...properties[0]!, name }).name).toBe(name);
    expect(ZoneSchema.parse({ ...zones[0]!, name }).name).toBe(name);
    expect(StandSchema.parse({ ...stands[0]!, name }).name).toBe(name);
    const stored = {
      ...harvest,
      id: crypto.randomUUID(),
      clubId: club.id,
      userId: crypto.randomUUID(),
      sex: 'unknown',
      shared: true,
      createdAt: harvest.harvestedAt,
      updatedAt: harvest.harvestedAt,
    };
    expect(HarvestSchema.parse({ ...stored, species: name }).species).toBe(name);
  });

  it('never repeats what was typed, and keeps accents, emoji and punctuation', () => {
    expect(TEXT_PROBLEMS.singleLine).not.toMatch(/North|Ridge/);
    for (const name of ['Ridge Line #2', 'Étang du Nord', 'Buck’s Hollow 🦌', '  Creek  ']) {
      expect(problem(ClubUpdateSchema, { name })).toBeNull();
    }
    // A line break at either end is trimmed away, so the stored name is one line.
    expect(ClubUpdateSchema.parse({ name: '\nOak Ridge\r\n' }).name).toBe('Oak Ridge');
  });
});

describe('notes', () => {
  it('keep their line breaks and tabs but refuse other control characters', () => {
    expect(notesSchema.parse('Big 8.\nNear the creek.\r\nDragged out.')).toBe(
      'Big 8.\nNear the creek.\r\nDragged out.',
    );
    expect(notesSchema.parse('Spot\tCount\n8\t2')).toBe('Spot\tCount\n8\t2');
    for (const notes of ['a\u0000b', 'a\u001b[2Jb', 'a\u000bb', 'a\u0085b']) {
      expect(problem(notesSchema, notes)).toBe(TEXT_PROBLEMS.notes);
    }
  });

  it('stored ones are still read', () => {
    const [stand] = sampleClubRecords().stands;
    expect(StandSchema.parse({ ...stand!, notes: 'a\u0000b' }).notes).toBe('a\u0000b');
  });
});

describe('textProblem (the editors’ words for a refused field)', () => {
  it("says a text rule's own words, else the field's own", () => {
    const refused = (value: string) => speciesSchema.safeParse(value).error!.issues;
    expect(textProblem(refused('Deer\nDoe'), 'Keep it short')).toBe(TEXT_PROBLEMS.singleLine);
    expect(textProblem(refused('x'.repeat(41)), 'Keep it short')).toBe('Keep it short');
  });
});

describe('date bounds', () => {
  it('lets an invite stay valid for the longest one offered, and no longer', () => {
    expect(INVITE_DAYS_MAX).toBe(Math.max(...INVITE_DAYS));
    const invite = (ms: number) => problem(inviteCreateSchemaAt(now), { expiresAt: at(ms) });
    for (const days of INVITE_DAYS) expect(invite(days * DAY_MS)).toBeNull();
    // The web admin's clock may run a little ahead of the club API's.
    expect(invite(INVITE_DAYS_MAX * DAY_MS + CLOCK_SKEW_MS)).toBeNull();
    expect(invite(INVITE_DAYS_MAX * DAY_MS + CLOCK_SKEW_MS + 1)).toBe(DATE_PROBLEMS.inviteTooLong);
    expect(problem(inviteCreateSchemaAt(now), { expiresAt: '9999-12-31T00:00:00.000Z' })).toBe(
      DATE_PROBLEMS.inviteTooLong,
    );
    expect(isInviteExpiryInReach(at(DAY_MS), now)).toBe(true);
  });

  it('refuses a harvest dated ahead of the clock beyond the skew allowance, on create and update', () => {
    const create = (ms: number) =>
      problem(harvestCreateSchemaAt(now), { species: 'Deer', harvestedAt: at(ms) });
    expect(create(-30 * DAY_MS)).toBeNull();
    // A phone set fast stamps its harvests ahead and may sync them much later: a day's allowance.
    expect(HARVEST_CLOCK_SKEW_MS).toBeGreaterThan(CLOCK_SKEW_MS);
    expect(create(CLOCK_SKEW_MS + MINUTE_MS)).toBeNull();
    expect(create(HARVEST_CLOCK_SKEW_MS)).toBeNull();
    expect(create(HARVEST_CLOCK_SKEW_MS + MINUTE_MS)).toBe(DATE_PROBLEMS.harvestAhead);
    const update = harvestUpdateSchemaAt(now);
    expect(problem(update, { harvestedAt: at(2 * DAY_MS) })).toBe(DATE_PROBLEMS.harvestAhead);
    // A patch without a date (sharing, unsharing) is not about the date.
    expect(problem(update, { shared: false })).toBeNull();
    expect(isNotFuture(at(0), now)).toBe(true);
  });

  it('reads a stored harvest dated ahead as it is', () => {
    expect(HarvestSchema.shape.harvestedAt.parse('2099-01-01T00:00:00.000Z')).toBe(
      '2099-01-01T00:00:00.000Z',
    );
  });

  it('keeps a season in order, within its years and at most a year long', () => {
    expect(seasonProblem(seasonOf(2026))).toBeNull();
    expect(seasonProblem({ from: '2026-12-31', to: '2026-09-01' })).toBe(DATE_PROBLEMS.seasonOrder);
    expect(seasonProblem({ from: '', to: '2026-09-01' })).toBe(DATE_PROBLEMS.seasonOrder);
    expect(seasonProblem({ from: '0001-01-01', to: '0001-02-01' })).toBe(DATE_PROBLEMS.seasonRange);
    expect(seasonProblem({ from: '2100-01-01', to: '2100-02-01' })).toBe(DATE_PROBLEMS.seasonRange);
    expect(seasonProblem({ from: '2000-01-01', to: '9999-12-31' })).toBe(DATE_PROBLEMS.seasonRange);
    // A full leap year is the longest.
    expect(seasonProblem({ from: '2028-01-01', to: '2028-12-31' })).toBeNull();
    expect(seasonProblem({ from: '2028-01-01', to: '2029-01-01' })).toBe(DATE_PROBLEMS.seasonRange);
    expect(seasonProblem({ from: SEASON_BOUNDS.earliest, to: SEASON_BOUNDS.earliest })).toBeNull();
    expect(seasonProblem({ from: SEASON_BOUNDS.latest, to: SEASON_BOUNDS.latest })).toBeNull();
    expect(isSeason(seasonOf(2026))).toBe(true);
  });
});

describe('guest pass ends', () => {
  const guestInvite = (memberExpiresAt: string) =>
    problem(inviteCreateSchemaAt(now), {
      role: 'guest',
      expiresAt: at(DAY_MS),
      memberExpiresAt,
    });
  const userId = '00000000-0000-4000-8000-0000000000aa';
  const latest = GUEST_PASS_DAYS_MAX * DAY_MS + CLOCK_SKEW_MS;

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

describe('one outline per shape', () => {
  const { properties, zones } = sampleClubRecords();
  const square = propertyLinePolygon(TEST_SQUARE);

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

  it.each(NOT_ONE_OUTLINE_SHAPES.map((shape) => [shape.type, shape] as const))(
    'still reads a stored %s with a hole or a second part, and measures its acres',
    (_type, boundary) => {
      expect(PropertySchema.parse({ ...properties[0]!, boundary }).boundary).toEqual(boundary);
      expect(ZoneSchema.parse({ ...zones[0]!, boundary }).boundary).toEqual(boundary);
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
