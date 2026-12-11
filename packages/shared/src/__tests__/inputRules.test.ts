// The input rules on names, notes and dates: refused on the way in (create and update), while
// stored data that breaks them is still read.
import {
  ClubCreateSchema,
  ClubSchema,
  ClubUpdateSchema,
  harvestCreateSchemaAt,
  HarvestCreateSchema,
  HarvestSchema,
  harvestUpdateSchemaAt,
  inviteCreateSchemaAt,
  PropertySchema,
  PropertyUpdateSchema,
  StandCreateSchema,
  StandSchema,
  StandUpdateSchema,
  ZoneSchema,
  ZoneUpdateSchema,
} from '../club';
import {
  CLOCK_SKEW_MS,
  DATE_PROBLEMS,
  HARVEST_CLOCK_SKEW_MS,
  INVITE_DAYS,
  INVITE_DAYS_MAX,
  isInviteExpiryInReach,
  isNotFuture,
  SEASON_BOUNDS,
} from '../dateBounds';
import { notesSchema, speciesSchema, TEXT_PROBLEMS, textProblem } from '../fields';
import { isSeason, seasonOf, seasonProblem } from '../harvestReport';
import { sampleClubRecords } from '../sample';
import { NOT_ONE_LINE_NAMES } from '../testing';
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
