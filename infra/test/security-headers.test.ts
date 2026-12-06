import {
  cognitoEndpoint,
  MAP_TILE_ORIGINS,
  STYLE_GLYPHS,
  placeSearchOrigins,
  TILE_SERVICES,
  USGS_BASEMAP_ORIGIN,
} from '@huntclub/shared';
import { dev } from '../config/dev';
import { cloudFor } from '../src/cloud';
import {
  contentSecurityPolicy,
  PERMISSIONS_POLICY,
  REFERRER_POLICY,
} from '../src/security-headers';

const directives = (csp: string) =>
  Object.fromEntries(
    csp.split('; ').map((d) => {
      const [name, ...sources] = d.split(' ');
      return [name!, sources];
    }),
  );

describe('Content-Security-Policy', () => {
  const csp = directives(contentSecurityPolicy(dev));

  it('allows only this origin, plus Cognito, the club API, the place search and the map tile hosts', () => {
    const cloud = cloudFor(dev);
    expect(csp['default-src']).toEqual(["'self'"]);
    expect(csp['connect-src']).toEqual([
      "'self'",
      new URL(cognitoEndpoint(cloud.region)).origin,
      new URL(cloud.clubApiUrl!).origin,
      // The club map's search: USGS The National Map's names and counties, read straight from
      // the browser. The Census geocoder sends no CORS headers, so the web never calls it: a
      // street address goes through the club API's geocode route (its origin is above).
      'https://carto.nationalmap.gov',
      // MapLibre fetches the map's tiles, glyphs and TileJSON straight from the catalog's hosts.
      ...MAP_TILE_ORIGINS.filter((origin) => origin !== 'https://carto.nationalmap.gov'),
    ]);
    expect(placeSearchOrigins('web')).toEqual(['https://carto.nationalmap.gov']);
    expect(csp['connect-src']).not.toContain('https://geocoding.geo.census.gov');
    // MapLibre decodes tiles into blob: and data: images.
    expect(csp['img-src']).toEqual(["'self'", 'data:', 'blob:', ...MAP_TILE_ORIGINS]);
    expect(csp['font-src']).toEqual(["'self'"]);
    // Its worker is our own file (setWorkerUrl), never a blob: or another host.
    expect(csp['worker-src']).toEqual(["'self'"]);
  });

  it("allows map tiles from exactly the style catalog's hosts, and nowhere else", () => {
    // The hosts come from the shared catalog: every tile service's tiles are on one of them, and
    // so are the vector style's glyphs.
    for (const service of Object.values(TILE_SERVICES)) {
      expect(MAP_TILE_ORIGINS).toContain(new URL(service.tileUrl.replace(/[{}]/g, '')).origin);
    }
    expect(MAP_TILE_ORIGINS).toContain(new URL(STYLE_GLYPHS.replace(/[{}]/g, '')).origin);
    // The aerial; the elevation tiles (AWS Terrain Tiles); OpenFreeMap's vectors and glyphs;
    // public land (PAD-US); the contour export. No CloudFront mirror yet.
    expect(MAP_TILE_ORIGINS).toEqual([
      USGS_BASEMAP_ORIGIN,
      'https://s3.amazonaws.com',
      'https://tiles.openfreemap.org',
      'https://edits.nationalmap.gov',
      'https://carto.nationalmap.gov',
    ]);
    expect(csp['img-src']!.filter((s) => s.startsWith('https:'))).toEqual([...MAP_TILE_ORIGINS]);
    for (const origin of MAP_TILE_ORIGINS) expect(csp['connect-src']).toContain(origin);
  });

  it('allows no inline scripts or styles at all: only files from this origin', () => {
    expect(csp['script-src']).toEqual(["'self'"]);
    expect(csp['style-src']).toEqual(["'self'"]);
    expect(contentSecurityPolicy(dev)).not.toMatch(/unsafe-inline|unsafe-eval|\*/);
  });

  it('blocks framing, plugins, other base URLs and other form targets', () => {
    expect(csp['frame-ancestors']).toEqual(["'none'"]);
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['base-uri']).toEqual(["'self'"]);
    expect(csp['form-action']).toEqual(["'self'"]);
  });

  it('fits a CloudFront response headers policy (1783 characters at most)', () => {
    expect(contentSecurityPolicy(dev).length).toBeLessThanOrEqual(1783);
  });
});

describe('other policies', () => {
  it('turn off the camera and microphone, keep location to this origin, and send no referrer from /join', () => {
    expect(PERMISSIONS_POLICY.value).toBe('camera=(), geolocation=(self), microphone=()');
    expect(REFERRER_POLICY).toEqual({
      site: 'strict-origin-when-cross-origin',
      join: 'no-referrer',
    });
  });
});
