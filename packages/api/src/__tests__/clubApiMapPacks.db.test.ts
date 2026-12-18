// Club API end to end on DynamoDB Local: map packs.
import { POLYGON, expectCode } from '@huntclub/club-data/testing';
import { SERVICE } from '@huntclub/club-data';
import {
  MAP_PACK_PROPERTY,
  type MapPack,
  type MapPackRequestResponse,
  type Polygon,
} from '@huntclub/shared';
import { call, oak, startMapPackBuild, useClubApiWorld, w } from '../testing/clubApiWorld';

useClubApiWorld();

const path = () => `/clubs/${oak()}/map-packs`;

const packs = async () => (await call('GET', path(), { as: 'max' })).body as MapPack[];

describe('map packs', () => {
  it('asks for a property first', async () => {
    await w.data.deleteProperty(SERVICE, oak(), w.property('Home Farm'));
    expect(await call('POST', path(), { as: 'ada', body: { basemap: 'topo' } })).toMatchObject({
      status: 400,
      body: { error: { code: 'invalid', message: MAP_PACK_PROPERTY.none } },
    });
  });

  it('starts a build for an admin, answers 202 and lists the pack as building', async () => {
    await w.data.updateClub(SERVICE, oak(), { boundary: POLYGON });
    const res = await call('POST', path(), { as: 'ada', body: { basemap: 'aerial', maxZoom: 14 } });
    expect(res).toMatchObject({
      status: 202,
      body: { packId: expect.any(String), tiles: expect.any(Number), bytes: expect.any(Number) },
    });
    const { packId } = res.body as MapPackRequestResponse;
    expect(startMapPackBuild).toHaveBeenCalledWith({
      clubId: oak(),
      packId,
      basemap: 'aerial',
      minZoom: 8,
      maxZoom: 14,
      bounds: [-90, 40, -89.99, 40.01],
      // Its map_pack_built is the asking admin's (productEvents).
      requestedBy: w.user('ada'),
    });
    expect(await packs()).toEqual([
      expect.objectContaining({ id: packId, status: 'building', source: 'usgs-imagery' }),
    ]);
  });

  it('allows one build at a time per club (409 while one is pending)', async () => {
    const res = await call('POST', path(), { as: 'ada', body: { basemap: 'topo' } });
    expect(res).toMatchObject({ status: 409, body: { error: { code: 'conflict' } } });
    const [pending] = await packs();
    const ready = { sizeBytes: 10, builtAt: new Date().toISOString() };
    await w.data.finishMapPack(SERVICE, oak(), pending!.id, { ready });
  });

  it('marks the pack failed and frees the club when the builder cannot be started', async () => {
    startMapPackBuild.mockRejectedValueOnce(new Error('lambda throttled'));
    expect((await call('POST', path(), { as: 'ada', body: { basemap: 'topo' } })).status).toBe(500);
    expect((await packs()).map((p) => p.status).sort()).toEqual(['failed', 'ready']);
    expect((await call('POST', path(), { as: 'ada', body: { basemap: 'topo' } })).status).toBe(202);
  });
});

describe('map packs', () => {
  it('refuses members, unknown basemaps and properties over the caps', async () => {
    expect((await call('POST', path(), { as: 'max', body: { basemap: 'topo' } })).status).toBe(403);
    expect((await call('POST', path(), { as: 'ada', body: { basemap: 'satellite' } })).status).toBe(
      400,
    );
    // Far over the caps. The shared property-line rule now refuses such a line on save, so it is
    // stored directly, as a club saved before the rule would hold it; the map-pack request's own
    // size check is the second line of defence.
    const huge: Polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [-95, 35],
          [-95, 45],
          [-85, 45],
          [-95, 35],
        ],
      ],
    };
    await expectCode(w.data.updateClub(SERVICE, oak(), { boundary: huge }), 'invalid');
    const [first] = await w.data.listProperties(SERVICE, oak());
    await w.storePropertyFields(oak(), first!.id, { boundary: huge });
    expect((await w.data.getClub(SERVICE, oak())).boundary).toEqual(huge);
    expect(await call('POST', path(), { as: 'ada', body: { basemap: 'topo' } })).toMatchObject({
      status: 400,
      body: { error: { code: 'invalid' } },
    });
  });

  it('needs an active subscription', async () => {
    await w.data.applyStripeEvent(SERVICE, {
      eventId: 'evt_mappack_lapsed',
      clubId: w.club('Pine Hollow'),
      stripeCustomerId: 'cus_pine',
      stripeSubscriptionId: `sub_${w.club('Pine Hollow')}`,
      planId: 'club_standard',
      status: 'canceled',
    });
    const res = await call('POST', `/clubs/${w.club('Pine Hollow')}/map-packs`, {
      as: 'pat',
      body: { basemap: 'topo' },
    });
    expect(res).toMatchObject({ status: 403, body: { error: { code: 'club_inactive' } } });
  });
});
