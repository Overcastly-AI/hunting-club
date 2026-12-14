// Club API end to end on DynamoDB Local: properties.
import { POLYGON, box } from '@huntclub/club-data/testing';
import { SERVICE } from '@huntclub/club-data';
import { mapPackFilesPrefix, PROPERTY_PROBLEMS, type Property } from '@huntclub/shared';
import { call, oak, useClubApiWorld, w } from '../testing/clubApiWorld';

useClubApiWorld();

const path = () => `/clubs/${oak()}/properties`;

const lease = box(-89, 41);

describe('properties', () => {
  it('lists them to members, and lets only admins add, rename and delete them', async () => {
    const listed = await call('GET', path(), { as: 'gus' });
    expect(listed).toMatchObject({ status: 200, body: [{ name: 'Home Farm', meshId: 1 }] });
    const body = { name: 'Creek Lease', boundary: lease };
    expect((await call('POST', path(), { as: 'max', body })).status).toBe(403);
    const created = await call('POST', path(), { as: 'ada', body });
    expect(created).toMatchObject({ status: 201, body: { name: 'Creek Lease', meshId: 2 } });
    const id = (created.body as Property).id;
    const renamed = await call('PATCH', `${path()}/${id}`, { as: 'ada', body: { name: 'North' } });
    expect(renamed).toMatchObject({ status: 200, body: { name: 'North' } });
    expect((await call('DELETE', `${path()}/${id}`, { as: 'max' })).status).toBe(403);
    expect((await call('DELETE', `${path()}/${id}`, { as: 'ada' })).status).toBe(204);
  });

  it("deletes a property's map pack files with it, and none of another property's", async () => {
    const made = await w.data.createProperty(SERVICE, oak(), {
      name: 'Pack Lease',
      boundary: lease,
    });
    const pack = await w.readyPack('Oak Ridge', made.id);
    const home = await w.readyPack('Oak Ridge', w.property('Home Farm'));
    const filesOf = (packId: string) => w.packFiles.list(mapPackFilesPrefix(oak(), packId));
    const homeFiles = await filesOf(home.id);
    expect((await filesOf(pack.id)).length).toBeGreaterThan(0);

    expect((await call('DELETE', `${path()}/${made.id}`, { as: 'max' })).status).toBe(403);
    expect((await filesOf(pack.id)).length).toBeGreaterThan(0);
    expect((await call('DELETE', `${path()}/${made.id}`, { as: 'ada' })).status).toBe(204);
    expect(await filesOf(pack.id)).toEqual([]);
    expect(await filesOf(home.id)).toEqual(homeFiles);
    await w.data.deleteMapPack(SERVICE, oak(), home.id);
  });

  it('refuses one on another property’s ground, in the rule’s words', async () => {
    const res = await call('POST', path(), {
      as: 'ada',
      body: { name: 'Again', boundary: POLYGON },
    });
    expect(res).toMatchObject({
      status: 400,
      body: {
        error: { code: 'invalid', message: PROPERTY_PROBLEMS.overlapsProperty('Home Farm') },
      },
    });
  });
});

describe('properties', () => {
  it('still gives the club its first property’s line as `boundary`, for older apps', async () => {
    expect((await call('GET', `/clubs/${oak()}`, { as: 'max' })).body).toMatchObject({
      boundary: POLYGON,
    });
  });
});
