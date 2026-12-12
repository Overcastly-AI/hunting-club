// Tile host: our copy of OpenFreeMap's TileJSON (the web basemap's vectors read it).
import { httpsOrigin } from '@huntclub/shared';
import {
  OPENFREEMAP_TILEJSON,
  tileHostName,
  upstreamOf,
  viaTileHost,
} from '@huntclub/shared/tileHost';
import type { EnvConfig } from '../../../config';
import { expect, type SmokeContext } from '../context';

/** The environment's tile host origin. */
export const tileHostOrigin = (config: EnvConfig) => httpsOrigin(tileHostName(config.domainName));

export async function tileJson({ check, config, fetch, site }: SmokeContext) {
  const tileHost = tileHostOrigin(config);
  const tileJsonUrl = viaTileHost(OPENFREEMAP_TILEJSON.upstream, tileHost);
  await check(`tile host serves the vector TileJSON ${tileJsonUrl}`, async () => {
    const res = await fetch(tileJsonUrl, { headers: { origin: site } });
    expect(res.status === 200, `GET → ${res.status}`);
    const type = res.headers.get('content-type') ?? '';
    expect(type.startsWith(OPENFREEMAP_TILEJSON.contentType), `content-type is ${type}`);
    const cors = res.headers.get('access-control-allow-origin');
    expect(cors === '*' || cors === site, `allow-origin is ${cors ?? 'missing'}`);
    const { tiles } = JSON.parse(await res.text()) as { tiles?: unknown };
    expect(Array.isArray(tiles) && tiles.length > 0, 'not a TileJSON with tiles');
    const off = (tiles as unknown[]).filter(
      (tile) => typeof tile !== 'string' || upstreamOf(tile, tileHost) === null,
    );
    expect(off.length === 0, `tiles off the tile host's mirrors: ${off.join(', ')}`);
    return `GET → 200 TileJSON, CORS ${cors}, tiles ${(tiles as string[]).join(', ')}`;
  });
}
