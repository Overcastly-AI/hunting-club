import { DAY_MS } from '../time';
import { InviteCreateSchema, inviteCreateSchemaAt } from '../club';

describe('invite requests', () => {
  const now = new Date('2026-12-09T12:00:00Z');
  const at = (days: number) => new Date(now.getTime() + days * DAY_MS).toISOString();
  const ok = (value: unknown) => inviteCreateSchemaAt(now).safeParse(value).success;

  it('a guest invite must say when the guest pass ends; a member invite must not', () => {
    expect(InviteCreateSchema.safeParse({ role: 'guest', expiresAt: at(1) }).success).toBe(false);
    expect(ok({ role: 'guest', expiresAt: at(1), memberExpiresAt: at(3) })).toBe(true);
    expect(ok({ role: 'member', expiresAt: at(1), memberExpiresAt: at(3) })).toBe(false);
    expect(ok({ expiresAt: at(1) })).toBe(true);
  });

  it('both dates must be later than the given clock', () => {
    expect(ok({ expiresAt: at(-1) })).toBe(false);
    expect(ok({ expiresAt: now.toISOString() })).toBe(false);
    expect(ok({ role: 'guest', expiresAt: at(1), memberExpiresAt: at(-0.1) })).toBe(false);
    // The same request is fine against an earlier clock.
    expect(
      inviteCreateSchemaAt(new Date(now.getTime() - 2 * DAY_MS)).safeParse({ expiresAt: at(-1) })
        .success,
    ).toBe(true);
  });
});
