// Club API end to end on DynamoDB Local: the input rules on names, dates and shapes.
import {
  DATE_PROBLEMS,
  GUEST_PASS_DAYS_MAX,
  HARVEST_CLOCK_SKEW_MS,
  INVITE_DAYS_MAX,
  MINUTE_MS,
  ONE_OUTLINE,
  TEXT_PROBLEMS,
} from '@huntclub/shared';
import { NOT_ONE_LINE_NAMES, NOT_ONE_OUTLINE_SHAPES } from '@huntclub/shared/testing';
import { call, oak, useClubApiWorld, w } from '../testing/clubApiWorld';

useClubApiWorld();

const refused = (res: { status: number; body: unknown }, words: string) =>
  expect(res).toEqual({ status: 400, body: { error: { code: 'invalid', message: words } } });

describe('input rules on names and dates (refused on the way in, stored data still read)', () => {
  it('refuses a name with a line break or control character, never echoing it', async () => {
    const stands = `/clubs/${oak()}/stands`;
    for (const name of NOT_ONE_LINE_NAMES) {
      refused(
        await call('PATCH', `/clubs/${oak()}`, { as: 'ada', body: { name } }),
        TEXT_PROBLEMS.singleLine,
      );
      refused(
        await call('POST', stands, {
          as: 'ada',
          body: { name, type: 'ladder', lat: 40, lon: -90 },
        }),
        TEXT_PROBLEMS.singleLine,
      );
      refused(
        await call('POST', `/clubs/${oak()}/harvests`, {
          as: 'max',
          body: { species: name, harvestedAt: w.clock.inDays(0) },
        }),
        TEXT_PROBLEMS.singleLine,
      );
    }
    refused(
      await call('POST', `/clubs/${oak()}/harvests`, {
        as: 'max',
        body: { species: 'Deer', notes: 'big\u0000one', harvestedAt: w.clock.inDays(0) },
      }),
      TEXT_PROBLEMS.notes,
    );
  });

  it('still reads a name stored with a line break, and lets it be renamed', async () => {
    await w.storeClubFields(oak(), { name: 'Oak\nRidge' });
    expect(await call('GET', `/clubs/${oak()}`, { as: 'max' })).toMatchObject({
      status: 200,
      body: { name: 'Oak\nRidge' },
    });
    const renamed = await call('PATCH', `/clubs/${oak()}`, {
      as: 'ada',
      body: { name: 'Oak Ridge' },
    });
    expect(renamed).toMatchObject({ status: 200, body: { name: 'Oak Ridge' } });
  });
});

describe('input rules on names and dates (refused on the way in, stored data still read)', () => {
  it('refuses a harvest dated ahead of its clock, on create and update', async () => {
    const harvests = `/clubs/${oak()}/harvests`;
    const ahead = new Date(
      w.clock.now().getTime() + HARVEST_CLOCK_SKEW_MS + MINUTE_MS,
    ).toISOString();
    refused(
      await call('POST', harvests, { as: 'max', body: { species: 'Deer', harvestedAt: ahead } }),
      DATE_PROBLEMS.harvestAhead,
    );
    const logged = await call('POST', harvests, {
      as: 'max',
      body: { species: 'Deer', harvestedAt: w.clock.inDays(0), shared: false },
    });
    expect(logged.status).toBe(201);
    const harvest = `${harvests}/${logged.body.id}`;
    refused(
      await call('PATCH', harvest, { as: 'max', body: { harvestedAt: ahead } }),
      DATE_PROBLEMS.harvestAhead,
    );
    expect((await call('DELETE', harvest, { as: 'max' })).status).toBe(204);
  });

  it("saves a phone's harvest upload once under its own id, however often it is sent", async () => {
    const harvests = `/clubs/${oak()}/harvests`;
    const id = '0e7a5b3c-2d4f-4a6b-9c8d-0e1f2a3b4c5d';
    const body = { id, species: 'Deer', harvestedAt: w.clock.inDays(0) };
    const first = await call('POST', harvests, { as: 'max', body });
    expect(first).toMatchObject({ status: 201, body: { id, userId: w.user('max') } });
    const again = await call('POST', harvests, { as: 'max', body });
    expect(again).toMatchObject({ status: 201, body: first.body });
    const listed = (await call('GET', harvests, { as: 'ada' })).body as { id: string }[];
    expect(listed.filter((h) => h.id === id)).toHaveLength(1);
    expect((await call('DELETE', `${harvests}/${id}`, { as: 'max' })).status).toBe(204);
  });

  it('refuses an invite that stays valid longer than the longest offered', async () => {
    refused(
      await call('POST', `/clubs/${oak()}/invites`, {
        as: 'ada',
        body: { expiresAt: w.clock.inDays(INVITE_DAYS_MAX + 1) },
      }),
      DATE_PROBLEMS.inviteTooLong,
    );
  });
});

describe('input rules on names and dates (refused on the way in, stored data still read)', () => {
  it('refuses a guest pass that ends more than a year ahead, on an invite or access', async () => {
    const late = w.clock.inDays(GUEST_PASS_DAYS_MAX + 1);
    refused(
      await call('POST', `/clubs/${oak()}/invites`, {
        as: 'ada',
        body: { role: 'guest', expiresAt: w.clock.inDays(1), memberExpiresAt: late },
      }),
      DATE_PROBLEMS.guestPassTooLong,
    );
    refused(
      await call('PUT', `/clubs/${oak()}/members/${w.user('gus')}/access`, {
        as: 'ada',
        body: { role: 'guest', expiresAt: late },
      }),
      DATE_PROBLEMS.guestPassTooLong,
    );
    const made = await call('POST', `/clubs/${oak()}/invites`, {
      as: 'ada',
      body: {
        role: 'guest',
        expiresAt: w.clock.inDays(1),
        memberExpiresAt: w.clock.inDays(GUEST_PASS_DAYS_MAX),
      },
    });
    expect(made.status).toBe(201);
    expect(
      (await call('DELETE', `/clubs/${oak()}/invites/${made.body.id}`, { as: 'ada' })).status,
    ).toBe(204);
  });

  it('refuses a shape with a hole or a second part, never echoing it', async () => {
    const home = `/clubs/${oak()}/properties/${w.property('Home Farm')}`;
    for (const boundary of NOT_ONE_OUTLINE_SHAPES) {
      const sends = [
        call('POST', `/clubs/${oak()}/properties`, {
          as: 'ada',
          body: { name: 'Lease', boundary },
        }),
        call('PATCH', home, { as: 'ada', body: { boundary } }),
        call('PATCH', `/clubs/${oak()}`, { as: 'ada', body: { boundary } }),
        call('POST', `/clubs/${oak()}/zones`, { as: 'ada', body: { name: 'Holed', boundary } }),
      ];
      for (const res of await Promise.all(sends)) refused(res, ONE_OUTLINE.problem);
    }
  });
});

describe('input rules on names and dates (refused on the way in, stored data still read)', () => {
  it('still reads a stored line with a hole or a second part', async () => {
    const id = w.property('Home Farm');
    const [saved] = (await call('GET', `/clubs/${oak()}/properties`, { as: 'max' })).body;
    try {
      for (const boundary of NOT_ONE_OUTLINE_SHAPES) {
        await w.storePropertyFields(oak(), id, { boundary });
        expect(await call('GET', `/clubs/${oak()}/properties`, { as: 'max' })).toMatchObject({
          status: 200,
          body: [{ id, boundary }],
        });
        const club = await call('GET', `/clubs/${oak()}`, { as: 'max' });
        expect(club.status).toBe(200);
        expect(Number.isFinite(club.body.acreage)).toBe(true);
      }
    } finally {
      await w.storePropertyFields(oak(), id, { boundary: saved.boundary });
    }
  });
});
