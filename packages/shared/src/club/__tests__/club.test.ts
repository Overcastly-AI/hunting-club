import { DAY_MS } from '../../time';
import {
  ClubCreateSchema,
  ClubSchema,
  ClubUpdateSchema,
  HarvestCreateSchema,
  InviteCreateSchema,
  inviteCreateSchemaAt,
} from '../club';
import { NOTES_MAX } from '../../fields';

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

describe('harvest notes', () => {
  const harvest = { species: 'Deer', harvestedAt: '2026-12-09T12:00:00.000Z' };

  it('are stored trimmed, and their cap counts what is left', () => {
    const padded = `  ${'n'.repeat(NOTES_MAX)}  `;
    expect(HarvestCreateSchema.parse({ ...harvest, notes: padded }).notes).toBe(
      'n'.repeat(NOTES_MAX),
    );
    expect(
      HarvestCreateSchema.safeParse({ ...harvest, notes: 'n'.repeat(NOTES_MAX + 1) }).success,
    ).toBe(false);
  });
});

describe('club time zone', () => {
  const ok = (timeZone: unknown) => ClubUpdateSchema.safeParse({ timeZone }).success;

  it('an admin may set an IANA zone, never an offset, a made-up zone or a non-string', () => {
    expect(ok('America/Chicago')).toBe(true);
    expect(ok('+01:00')).toBe(false);
    expect(ok('Mars/Olympus_Mons')).toBe(false);
    expect(ok(-6)).toBe(false);
  });

  it('is optional on a new club, and a stored club without one still reads', () => {
    expect(ClubCreateSchema.parse({ name: 'Oak Ridge' }).timeZone).toBeUndefined();
    expect(
      ClubCreateSchema.parse({ name: 'Oak Ridge', timeZone: 'America/Chicago' }).timeZone,
    ).toBe('America/Chicago');
    const stored = {
      id: '0b9f3c1e-6a43-4c8e-9d65-0d2f1b6f1a11',
      name: 'Oak Ridge',
      region: 'US',
      overdueGraceMinutes: 30,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    };
    expect(ClubSchema.parse(stored).timeZone).toBeUndefined();
    expect(ClubSchema.parse({ ...stored, timeZone: 'America/Chicago' }).timeZone).toBe(
      'America/Chicago',
    );
  });
});
