// A stand-in for the tile host (tiles.<domain>, infra/src/stacks/tiles-stack.ts) in a Playwright
// browser, for shots taken before it is deployed or with a build not yet uploaded: every
// mirrored path is fetched from its upstream (`upstreamOf`), our copy of OpenFreeMap's TileJSON
// is made as the hourly Lambda makes it (`mirrorTileJson`), and our archives (HOSTED_ARCHIVES:
// the contours, public land) are read by range from local files. Set an archive's variable
// (`standInVariable`: TILE_HOST_CONTOURS, TILE_HOST_PUBLIC_LAND) to its local .pmtiles to use
// it (shoot.ts); an archive with none is a 404.
import { closeSync, openSync, readSync, statSync } from 'node:fs';
import {
  HOSTED_ARCHIVES,
  mirrorTileJson,
  OPENFREEMAP_TILEJSON,
  TILE_HOST,
  upstreamOf,
  type HostedArchive,
} from '@huntclub/shared';

interface Route {
  request(): { url(): string; headers(): Record<string, string> };
  fulfill(o: {
    status: number;
    headers?: Record<string, string>;
    body?: Buffer | string;
  }): Promise<void>;
}
export interface RoutableContext {
  route(url: string, handler: (route: Route) => Promise<void>): Promise<void>;
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };

/** The archive's bytes in `range` (`bytes=a-b`), or all of them. */
function readRange(file: string, range: string | undefined): { status: number; body: Buffer } {
  const size = statSync(file).size;
  const [, from, to] = /bytes=(\d+)-(\d*)/.exec(range ?? '')?.map(Number) ?? [];
  const start = from ?? 0;
  const end = Math.min(to || size - 1, size - 1);
  const body = Buffer.alloc(end - start + 1);
  const fd = openSync(file, 'r');
  try {
    readSync(fd, body, 0, body.length, start);
  } finally {
    closeSync(fd);
  }
  return { status: from === undefined ? 200 : 206, body };
}

/** The variable naming an archive's local file: TILE_HOST_ and its prefix (contours/: CONTOURS). */
export const standInVariable = (archive: HostedArchive): string =>
  `TILE_HOST_${archive.prefix.replace(/\/$/, '').replace(/-/g, '_').toUpperCase()}`;

/** The local archives the environment names, by prefix (none: no stand-in). */
export function standInArchives(env: NodeJS.ProcessEnv): Map<string, string> {
  return new Map(
    HOSTED_ARCHIVES.flatMap((archive) => {
      const file = env[standInVariable(archive)];
      return file ? [[archive.prefix, file] as const] : [];
    }),
  );
}

/** Routes the context's tile host requests to the upstreams and `archives` (see the header). */
export async function standInTileHost(
  context: RoutableContext,
  archives: ReadonlyMap<string, string>,
): Promise<void> {
  await context.route(`${TILE_HOST}/**`, async (route) => {
    const url = route.request().url();
    const path = url.slice(TILE_HOST.length);
    const prefix = HOSTED_ARCHIVES.find((a) => path.startsWith(`/${a.prefix}`))?.prefix;
    if (prefix) {
      const file = archives.get(prefix);
      if (!file) {
        await route.fulfill({ status: 404, headers: CORS });
        return;
      }
      const { status, body } = readRange(file, route.request().headers()['range']);
      await route.fulfill({
        status,
        headers: { ...CORS, 'content-type': 'application/octet-stream' },
        body,
      });
      return;
    }
    if (path === `/${OPENFREEMAP_TILEJSON.key}`) {
      const upstream: unknown = await (await fetch(OPENFREEMAP_TILEJSON.upstream)).json();
      await route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': OPENFREEMAP_TILEJSON.contentType },
        body: JSON.stringify(mirrorTileJson(upstream, TILE_HOST)),
      });
      return;
    }
    const upstream = upstreamOf(url);
    if (!upstream) {
      await route.fulfill({ status: 404, headers: CORS });
      return;
    }
    const response = await fetch(upstream);
    await route.fulfill({
      status: response.status,
      headers: {
        ...CORS,
        'content-type': response.headers.get('content-type') ?? 'application/octet-stream',
      },
      body: Buffer.from(await response.arrayBuffer()),
    });
  });
}
