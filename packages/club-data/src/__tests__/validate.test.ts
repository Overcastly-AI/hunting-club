import {
  ClubCreateRequestSchema,
  DATE_PROBLEMS,
  DAY_MS,
  DISPLAY_NAME_PROBLEMS,
  GUEST_PASS_DAYS_MAX,
  memberAccessUpdateSchemaAt,
  ONE_OUTLINE,
  PropertyUpdateSchema,
  TEXT_PROBLEMS,
} from '@huntclub/shared';
import { NOT_ONE_LINE_NAMES, NOT_ONE_OUTLINE_SHAPES } from '@huntclub/shared/testing';
import { ClubDataError, invalidMessage, validate } from '..';

/** The message validate refuses `input` with. */
function refusal(schema: Parameters<typeof validate>[0], input: unknown): string {
  try {
    validate(schema, input);
  } catch (error) {
    expect(error).toBeInstanceOf(ClubDataError);
    expect((error as ClubDataError).code).toBe('invalid');
    return (error as ClubDataError).message;
  }
  throw new Error('accepted');
}

describe('validate', () => {
  it('names an unknown field by where it is, never by what was sent', () => {
    const sent = '<img src=x onerror=alert(1)>';
    const message = refusal(ClubCreateRequestSchema, {
      club: { name: 'Oak Ridge', [sent]: 1 },
      admin: { displayName: 'Ada', initials: 'AD' },
    });
    expect(message).toBe('club: unknown field');
    expect(refusal(PropertyUpdateSchema, { [sent]: 1 })).toBe('unknown field');
  });

  it("puts the field before zod's own words", () => {
    expect(refusal(PropertyUpdateSchema, { acreage: 1e308 })).toMatch(/^acreage: /);
    expect(refusal(PropertyUpdateSchema, { name: 'x'.repeat(61) })).toMatch(/^name: /);
  });

  it("keeps a shared rule's own words as they are (the editors show them)", () => {
    const message = refusal(ClubCreateRequestSchema, {
      club: { name: 'Oak Ridge' },
      admin: { displayName: ' ', initials: 'AD' },
    });
    expect(message).toBe(DISPLAY_NAME_PROBLEMS.empty);
  });

  it('refuses a line break in a name in the rule’s words, never the name', () => {
    for (const name of NOT_ONE_LINE_NAMES) {
      expect(refusal(PropertyUpdateSchema, { name })).toBe(TEXT_PROBLEMS.singleLine);
    }
  });

  it('refuses a hole or a second part in a shape in the rule’s words, never the coordinates', () => {
    for (const boundary of NOT_ONE_OUTLINE_SHAPES) {
      expect(refusal(PropertyUpdateSchema, { boundary })).toBe(ONE_OUTLINE.problem);
    }
  });

  it('refuses a guest pass ending more than a year ahead in the rule’s words', () => {
    const now = new Date('2026-12-11T12:00:00.000Z');
    const expiresAt = new Date(now.getTime() + (GUEST_PASS_DAYS_MAX + 1) * DAY_MS).toISOString();
    expect(refusal(memberAccessUpdateSchemaAt(now), { role: 'guest', expiresAt })).toBe(
      DATE_PROBLEMS.guestPassTooLong,
    );
  });

  it('says invalid when there is no issue to tell', () => {
    expect(invalidMessage(undefined)).toBe('invalid');
  });
});
