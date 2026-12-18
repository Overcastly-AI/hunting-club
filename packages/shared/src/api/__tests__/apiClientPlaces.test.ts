// The club API client's property, stand, zone, harvest, address and key calls; entitlement; and
// map pack requests.

import { apiPath, API_PATHS } from '../apiPaths';
import {
  clubPlanState,
  entitlementFor,
  ENTITLEMENT_GRACE_DAYS,
  hasClubFeatures,
} from '../../entitlement';
import { DOWNLOAD_LIMITS } from '../../tiles/maps';
import { ZONE_SHAPE_PROBLEMS, propertyLinePolygon } from '../../map/propertyLine';
import { SAMPLE_PROPERTY } from '../../sample';
import { DATE_PROBLEMS, HARVEST_CLOCK_SKEW_MS } from '../../dateBounds';
import { DAY_MS, HOUR_MS } from '../../time';

import { CLUB, ISO, client, stand } from '../../testing/apiClientFixtures';

describe('club API client', () => {
  it('places, moves and removes stands and zones at the shared paths, checked first', async () => {
    const zone = {
      id: '00000000-0000-4000-8000-000000000003',
      clubId: CLUB,
      meshId: 1,
      name: 'North',
      boundary: SAMPLE_PROPERTY.zones.north.boundary,
      active: true,
      createdAt: ISO,
      updatedAt: ISO,
    };
    const { api, calls } = client([
      { status: 201, body: stand },
      { status: 200, body: { ...stand, name: 'Big Oak' } },
      { status: 204 },
      { status: 201, body: zone },
      { status: 200, body: zone },
      { status: 204 },
    ]);
    const { lat, lon, type } = stand;
    expect(await api.createStand(CLUB, { name: 'Oak', type: 'ladder', lat, lon })).toEqual(stand);
    expect((await api.updateStand(CLUB, stand.id, { name: 'Big Oak' })).name).toBe('Big Oak');
    expect(await api.deleteStand(CLUB, stand.id)).toBeUndefined();
    expect(await api.createZone(CLUB, { name: 'North', boundary: zone.boundary })).toEqual(zone);
    await api.updateZone(CLUB, zone.id, { name: 'North' });
    await api.deleteZone(CLUB, zone.id);
    expect(calls.map((c) => `${c.method} ${c.url.replace('https://api.test', '')}`)).toEqual([
      `POST /clubs/${CLUB}/stands`,
      `PATCH /clubs/${CLUB}/stands/${stand.id}`,
      `DELETE /clubs/${CLUB}/stands/${stand.id}`,
      `POST /clubs/${CLUB}/zones`,
      `PATCH /clubs/${CLUB}/zones/${zone.id}`,
      `DELETE /clubs/${CLUB}/zones/${zone.id}`,
    ]);
    expect(calls[0]!.body).toEqual({ name: 'Oak', type, lat, lon, active: true });
    // Refused before sending: a blank stand name, a zone that crosses itself.
    await expect(api.createStand(CLUB, { name: ' ', type, lat, lon })).rejects.toThrow();
    const bowTie = propertyLinePolygon([
      [-90, 40],
      [-89.99, 40.01],
      [-89.99, 40],
      [-90, 40.01],
    ]);
    await expect(api.createZone(CLUB, { name: 'X', boundary: bowTie })).rejects.toThrow(
      ZONE_SHAPE_PROBLEMS.crosses,
    );
    expect(calls).toHaveLength(6);
  });
});

describe('club API client', () => {
  it("shares a hunter's harvest with POST under the phone's id, and edits it with PATCH", async () => {
    const id = '00000000-0000-4000-8000-000000000004';
    const harvestedAt = new Date(Date.now() - HOUR_MS).toISOString();
    const harvest = {
      id,
      clubId: CLUB,
      userId: '00000000-0000-4000-8000-0000000000aa',
      species: 'Deer',
      sex: 'male' as const,
      shared: true,
      harvestedAt,
      createdAt: ISO,
      updatedAt: ISO,
    };
    const { api, calls } = client([
      { status: 201, body: harvest },
      { status: 200, body: { ...harvest, shared: false } },
    ]);
    expect(
      await api.createHarvest(CLUB, { id, species: ' Deer ', sex: 'male', harvestedAt }),
    ).toEqual(harvest);
    expect((await api.updateHarvest(CLUB, id, { shared: false })).shared).toBe(false);
    expect(calls.map((c) => `${c.method} ${c.url.replace('https://api.test', '')}`)).toEqual([
      `POST /clubs/${CLUB}/harvests`,
      `PATCH /clubs/${CLUB}/harvests/${id}`,
    ]);
    // The shared rule's defaults and trimming, and the phone's id so a resend is the same one.
    expect(calls[0]!.body).toEqual({ id, species: 'Deer', sex: 'male', shared: true, harvestedAt });
    // A phone clock a little ahead is allowed (HARVEST_CLOCK_SKEW_MS); a day and more is not.
    const aheadOk = new Date(Date.now() + HOUR_MS).toISOString();
    const { api: again, calls: sent } = client([{ status: 201, body: harvest }]);
    await again.createHarvest(CLUB, { id, species: 'Deer', harvestedAt: aheadOk });
    expect(sent).toHaveLength(1);
    const tooFar = new Date(Date.now() + HARVEST_CLOCK_SKEW_MS + HOUR_MS).toISOString();
    await expect(api.createHarvest(CLUB, { species: 'Deer', harvestedAt: tooFar })).rejects.toThrow(
      DATE_PROBLEMS.harvestAhead,
    );
    await expect(api.createHarvest(CLUB, { species: ' ', harvestedAt })).rejects.toThrow();
    expect(calls).toHaveLength(2);
  });
});

describe('club API client', () => {
  it('looks up a street address for the club with GET ?q= and keeps only {label, lat, lon}', async () => {
    const found = { label: '2101 6TH ST, TUSCALOOSA, AL, 35401', lat: 33.21, lon: -87.564 };
    const { api, calls } = client([{ status: 200, body: { results: [found] } }]);
    expect(await api.geocodeAddress(CLUB, '2101 6th St Tuscaloosa')).toEqual([found]);
    expect(calls[0]).toMatchObject({
      url: `https://api.test/clubs/${CLUB}/geocode?q=2101+6th+St+Tuscaloosa`,
      method: 'GET',
      headers: { authorization: 'Bearer tok' },
    });
    const bad = client([{ status: 200, body: { results: [{ label: 'x', lat: 200, lon: 0 }] } }]);
    await expect(bad.api.geocodeAddress(CLUB, '1 Main St')).rejects.toMatchObject({
      code: 'bad_response',
    });
  });

  it("resets the club key with PUT to the secret path, and refuses a key that isn't 32 bytes", async () => {
    const channelKey = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
    const secret = { clubId: CLUB, channelKey, keyVersion: 2, createdAt: ISO, updatedAt: ISO };
    const { api, calls } = client([{ status: 200, body: secret }]);
    expect(await api.resetClubKey(CLUB, { channelKey })).toEqual(secret);
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['PUT', `https://api.test${apiPath(API_PATHS.secret, { clubId: CLUB })}`],
    ]);
    expect(calls[0]!.body).toEqual({ channelKey });
    const short = btoa(String.fromCharCode(...new Uint8Array(16)));
    await expect(api.resetClubKey(CLUB, { channelKey: short })).rejects.toThrow();
    expect(calls).toHaveLength(1);
  });

  it('validates the redeem request before sending it', async () => {
    const { api, calls } = client([]);
    await expect(
      api.redeemInvite({ token: 'short', displayName: 'A', initials: 'A' }),
    ).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });
});

describe('entitlementFor', () => {
  it('opens features until paid-through plus the grace period for entitled statuses', () => {
    const e = entitlementFor(CLUB, { status: 'past_due', paidThrough: ISO });
    expect(Date.parse(e.featuresUntil!) - Date.parse(ISO)).toBe(ENTITLEMENT_GRACE_DAYS * DAY_MS);
  });

  it('keeps features closed when canceled or without a subscription', () => {
    expect(
      entitlementFor(CLUB, { status: 'canceled', paidThrough: ISO }).featuresUntil,
    ).toBeUndefined();
    expect(entitlementFor(CLUB, undefined)).toEqual({ clubId: CLUB });
  });
});

describe('hasClubFeatures', () => {
  it('is closed without an entitlement or a featuresUntil date', () => {
    expect(hasClubFeatures(null, 0)).toBe(false);
    expect(hasClubFeatures({}, 0)).toBe(false);
    expect(hasClubFeatures(entitlementFor(CLUB, undefined), 0)).toBe(false);
  });

  it('is open until featuresUntil (ISO from the API or epoch ms on a phone), then freezes', () => {
    const until = Date.parse(ISO);
    for (const featuresUntil of [ISO, until]) {
      expect(hasClubFeatures({ featuresUntil }, until - 1)).toBe(true);
      expect(hasClubFeatures({ featuresUntil }, new Date(until))).toBe(false);
    }
  });
});

describe('clubPlanState', () => {
  const until = Date.parse(ISO) + ENTITLEMENT_GRACE_DAYS * DAY_MS;

  it('is none before the club ever checked out (the trial is on offer)', () => {
    expect(clubPlanState(null, 0)).toBe('none');
    expect(clubPlanState(undefined, 0)).toBe('none');
  });

  it('is open exactly while the entitlement opens club features, then lapsed', () => {
    for (const status of ['trialing', 'active', 'past_due'] as const) {
      const sub = { status, paidThrough: ISO };
      expect(clubPlanState(sub, until - 1)).toBe('open');
      expect(hasClubFeatures(entitlementFor(CLUB, sub), until - 1)).toBe(true);
      expect(clubPlanState(sub, until)).toBe('lapsed');
    }
    expect(clubPlanState({ status: 'canceled', paidThrough: ISO }, 0)).toBe('lapsed');
  });
});

describe('map packs', () => {
  it('requests a pack with the defaults filled in and parses the 202 answer', async () => {
    const answer = { packId: '00000000-0000-4000-8000-000000000003', tiles: 120, bytes: 4_000_000 };
    const { api, calls } = client([{ status: 202, body: answer }]);
    expect(await api.requestMapPack(CLUB, { basemap: 'topo' })).toEqual(answer);
    expect(calls[0]).toMatchObject({
      url: `https://api.test/clubs/${CLUB}/map-packs`,
      method: 'POST',
    });
    expect(calls[0]!.body).toEqual({
      basemap: 'topo',
      minZoom: DOWNLOAD_LIMITS.minZoom,
      maxZoom: DOWNLOAD_LIMITS.maxZoom,
    });
  });

  it('refuses a bad request before calling the server', async () => {
    const { api, calls } = client([]);
    await expect(
      api.requestMapPack(CLUB, { basemap: 'topo', minZoom: 15, maxZoom: 9 }),
    ).rejects.toThrow('minZoom must not exceed maxZoom');
    expect(calls).toHaveLength(0);
  });
});
