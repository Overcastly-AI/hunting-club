import { OPENFREEMAP_TILEJSON } from '@huntclub/shared/tileHost';
import { refreshTileJson } from '../tileJson';

const HOST = 'https://tiles.example.test';
const UPSTREAM = {
  tilejson: '3.0.0',
  tiles: ['https://tiles.openfreemap.org/planet/20261122_124456_pt/{z}/{x}/{y}.pbf'],
};

describe('refreshTileJson', () => {
  it('stores the TileJSON with its tiles on the tile host', async () => {
    const put = jest.fn(async () => undefined);
    const fetch = jest.fn(async () => ({ status: 200, json: async () => UPSTREAM }));
    const tiles = await refreshTileJson({ fetch, putObject: put, host: HOST });
    expect(fetch).toHaveBeenCalledWith(OPENFREEMAP_TILEJSON.upstream);
    expect(tiles).toBe(`${HOST}/planet/20261122_124456_pt/{z}/{x}/{y}.pbf`);
    expect(put).toHaveBeenCalledWith(
      OPENFREEMAP_TILEJSON.key,
      JSON.stringify({ ...UPSTREAM, tiles: [tiles] }),
    );
  });

  it.each([
    ['an upstream error', { status: 503, json: async () => UPSTREAM }],
    [
      'a TileJSON off the mirror',
      { status: 200, json: async () => ({ tiles: ['https://x.test/{z}'] }) },
    ],
  ])('stores nothing on %s (the last good copy keeps serving)', async (_, response) => {
    const put = jest.fn(async () => undefined);
    await expect(
      refreshTileJson({ fetch: async () => response, putObject: put, host: HOST }),
    ).rejects.toThrow();
    expect(put).not.toHaveBeenCalled();
  });
});
