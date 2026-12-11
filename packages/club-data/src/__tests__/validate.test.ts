import {
  ClubCreateRequestSchema,
  DISPLAY_NAME_PROBLEMS,
  PropertyUpdateSchema,
  TEXT_PROBLEMS,
} from '@huntclub/shared';
import { NOT_ONE_LINE_NAMES } from '@huntclub/shared/testing';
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

  it('says invalid when there is no issue to tell', () => {
    expect(invalidMessage(undefined)).toBe('invalid');
  });
});
