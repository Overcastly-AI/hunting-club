// The dev smoke check against site files and the tile host.
import { SITEMAP_FILE } from '@huntclub/site/routes';
import { dev } from '../config/dev';
import { runSmoke } from '../src/smoke';
import type { SmokeFetch } from '../src/smoke/context';
import {
  CLOUD,
  fakeDev,
  SITE,
  TILE_HOST,
  TILE_JSON_URL,
  tileJson,
  UPSTREAM_TILES,
} from './smokeDev';

describe('dev smoke check', () => {
  it('fails when the sitemap is missing', async () => {
    const { fetch } = fakeDev({ [`${SITE}/${SITEMAP_FILE}`]: 404 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.name)).toEqual([`/${SITEMAP_FILE} lists the site`]);
  });

  it('fails a missing file answered with 403 instead of 404', async () => {
    const { fetch } = fakeDev({ [`${SITE}/assets/smoke-missing.js`]: 403 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.detail)).toEqual(['GET /assets/smoke-missing.js → 403']);
  });

  it('fails when /favicon.ico is a raw 404 instead of the icon', async () => {
    const { fetch } = fakeDev({ [`${SITE}/favicon.ico`]: 404 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.name)).toEqual(['/favicon.ico is served']);
  });

  it('fails when robots.txt or the favicon is missing', async () => {
    const { fetch } = fakeDev({ [`${SITE}/robots.txt`]: 404, [`${SITE}/favicon.svg`]: 404 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.name).sort()).toEqual([
      '/robots.txt matches infra',
      'favicon is served',
    ]);
  });

  it('fails when the tile host has no TileJSON copy (the dev basemap without vectors)', async () => {
    const { fetch } = fakeDev({ [TILE_JSON_URL]: 404 });
    const failed = (await runSmoke(dev, fetch, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => [r.name, r.detail])).toEqual([
      [`tile host serves the vector TileJSON ${TILE_JSON_URL}`, 'GET → 404'],
    ]);
  });
});

describe('dev smoke check', () => {
  it("fails a TileJSON whose tiles are still on OpenFreeMap's host", async () => {
    const { fetch } = fakeDev();
    const unmirrored: SmokeFetch = async (url, init) => {
      const res = await fetch(url, init);
      return url === TILE_JSON_URL ? { ...res, text: async () => tileJson(UPSTREAM_TILES) } : res;
    };
    const failed = (await runSmoke(dev, unmirrored, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => r.detail)).toEqual([
      `tiles off the tile host's mirrors: ${UPSTREAM_TILES}`,
    ]);
  });

  it('fails a tile host root that lists the bucket (UAT 2026-12-11)', async () => {
    const { fetch } = fakeDev();
    const listing: SmokeFetch = async (url, init) => {
      const res = await fetch(url, init);
      return url === `${TILE_HOST}/`
        ? {
            ...res,
            status: 200,
            text: async () => '<ListBucketResult><Name>b</Name></ListBucketResult>',
          }
        : res;
    };
    const failed = (await runSmoke(dev, listing, CLOUD)).filter((r) => !r.ok);
    expect(failed.map((r) => [r.name, r.detail])).toEqual([
      [`tile host root ${TILE_HOST}/ does not list the bucket`, 'GET → 200'],
    ]);
  });
});
