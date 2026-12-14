// Set-up shared by the input rule tests. Not for production code.

/** The first issue's words, or null when the schema passes `value`. */
export const problem = (
  schema: { safeParse(v: unknown): { error?: { issues: { message: string }[] } } },
  value: unknown,
) => schema.safeParse(value).error?.issues[0]?.message ?? null;

export const now = new Date('2026-12-11T12:00:00.000Z');

export const at = (ms: number) => new Date(now.getTime() + ms).toISOString();
