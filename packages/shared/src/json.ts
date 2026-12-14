/**
 * Reading back JSON this app saved itself (a SQLite row, a keystore value): a damaged one never
 * throws. Each reader then checks the shape it expects (isRecord and its own fields).
 */

/** `raw` read back as JSON, or undefined when there is none or it is damaged. */
export function parsedJson(raw: string | null | undefined): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    // Damaged (half a write, a hand edit): read as none, never a crash.
    return undefined;
  }
}

/** A JSON object (not null, not an array). */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
