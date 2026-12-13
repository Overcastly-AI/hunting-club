// @vitest-environment node
// The kit server the browser checks run on (scripts/kitServer.ts), as CloudFront serves the
// admin: every ready pack the demo lists is an archive it serves, and a pack it does not hold is
// a 404, never the admin's index.html (which the map would read as a broken archive).
import { mapPackPath, mapPackKey } from '@huntclub/shared';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { Server } from 'node:http';
import { DEMO_SCENARIOS } from '../demo/demoScenarios';
import { demoServices } from '../demo/demoServices';
import { KIT_DIST, serveKit } from '../../scripts/kitServer';
import { samplePackFile } from '../../scripts/samplePackFile';

/** A PMTiles archive starts with these bytes. */
const MAGIC = 'PMTiles';

let web: string;
let server: Server;
let origin: string;
beforeAll(async () => {
  // A stand-in kit build beside the committed sample pack.
  web = mkdtempSync(join(tmpdir(), 'kit-'));
  mkdirSync(KIT_DIST(web));
  writeFileSync(join(KIT_DIST(web), 'index.html'), '<!doctype html>');
  mkdirSync(dirname(samplePackFile(web)), { recursive: true });
  copyFileSync(samplePackFile(), samplePackFile(web));
  ({ server, origin } = await serveKit(web));
});
afterAll(() => {
  server.close();
  rmSync(web, { recursive: true, force: true });
});

const head = (path: string) =>
  fetch(`${origin}${path}`, { headers: { range: `bytes=0-${MAGIC.length - 1}` } });

it('serves every ready pack the demo lists as an archive', async () => {
  for (const scenario of DEMO_SCENARIOS) {
    if (['signedOut', 'signUp', 'loading', 'noClub'].includes(scenario)) continue;
    const packs = await demoServices(scenario).api!.listMapPacks();
    for (const pack of packs.filter((p) => p.status === 'ready')) {
      const response = await head(mapPackPath(pack));
      expect(response.status, `${scenario}: ${pack.s3Key}`).toBe(206);
      expect(new TextDecoder().decode(await response.arrayBuffer())).toBe(MAGIC);
    }
  }
});

it('answers 404 for a pack it does not hold, as CloudFront does', async () => {
  const missing = await head(
    mapPackPath({ s3Key: mapPackKey(crypto.randomUUID(), crypto.randomUUID()) }),
  );
  expect(missing.status).toBe(404);
  expect(await missing.text()).toBe('');
  // The admin's own routes still fall back to its page.
  expect((await fetch(`${origin}/app/club`)).status).toBe(200);
});
