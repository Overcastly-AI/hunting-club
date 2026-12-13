// Still pictures of the shared map styles (@huntclub/shared mapStyle), drawn by the web's own
// MapLibre GL JS in headless Chromium against the real tile hosts, with the web's own pmtiles
// protocol (src/map/packProtocol.ts, bundled for the page by Vite) so the hosted archives (the
// contours) draw as the web and app draw them: the Layers thumbnails
// (basemap-thumbs.ts) and the render check (map-renders.ts). Playwright is the preinstalled
// copy, loaded by name from NODE_PATH as scripts/shoot.ts loads it, never a dependency:
//   NODE_PATH=/opt/node-tools/node_modules node ../scripts/run-ts.mjs scripts/<script>.ts
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { MapStyle } from '@huntclub/shared';
import type { Rollup } from 'vite';

export const WEB = process.cwd();

/** Where a still looks, its size in CSS px and its pixel ratio. */
export interface StillView {
  center: [number, number];
  zoom: number;
  width: number;
  height: number;
  scale?: number;
  /** Tilted (degrees from straight down) and the camera's limit for it (TILT in mapStyle.ts). */
  pitch?: number;
  maxPitch?: number;
}

/** The page MapLibre draws on: one full-size map, `draw` resolving once every tile is in. */
const PAGE = `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="/maplibre-gl.css">
<style>html,body{margin:0}#map{position:absolute;inset:0}</style>
<div id="map"></div>
<script type="module">
import { addProtocol, Map, setWorkerUrl } from '/maplibre-gl.mjs';
import { PACK_PROTOCOL, packProtocol } from '/pack-protocol.mjs';
setWorkerUrl('/maplibre-gl-worker.mjs');
addProtocol(PACK_PROTOCOL, packProtocol());
window.draw = (style, view) => new Promise((resolve, reject) => {
  const map = new Map({ container: 'map', style, center: view.center, zoom: view.zoom,
    pitch: view.pitch ?? 0, maxPitch: view.maxPitch ?? 60,
    interactive: false, attributionControl: false, fadeDuration: 0 });
  const failed = [];
  map.on('error', (e) => failed.push(String(e.error?.message ?? e.error)));
  map.once('idle', () => resolve(failed));
  setTimeout(() => reject(new Error('the map did not settle: ' + failed.join('; '))), 60000);
});
</script>`;

/** MapLibre's own files, from its dist. */
const FILES: Record<string, [string, string]> = {
  '/maplibre-gl.mjs': ['maplibre-gl.mjs', 'text/javascript'],
  '/maplibre-gl-worker.mjs': ['maplibre-gl-worker.mjs', 'text/javascript'],
  '/maplibre-gl.css': ['maplibre-gl.css', 'text/css'],
};

/** The web's pmtiles protocol (maplibre.ts registers the same), as one ES module for the page. */
async function bundleProtocol(load: NodeJS.Require): Promise<string> {
  // Loaded at run time from node_modules, never bundled into the script (scripts/run-ts.mjs).
  const { build } = (await import(
    pathToFileURL(load.resolve('vite')).href
  )) as typeof import('vite');
  const built = await build({
    configFile: false,
    root: WEB,
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: { entry: join(WEB, 'src', 'map', 'packProtocol.ts'), formats: ['es'] },
    },
  });
  const [output] = (Array.isArray(built) ? built : [built]) as Rollup.RollupOutput[];
  const chunk = output?.output.find((file) => file.type === 'chunk' && file.isEntry);
  if (chunk?.type !== 'chunk') throw new Error('the pmtiles protocol did not bundle');
  return chunk.code;
}

interface Page {
  goto(url: string): Promise<unknown>;
  waitForFunction(fn: string): Promise<unknown>;
  evaluate<T>(fn: string): Promise<T>;
  screenshot(o: object): Promise<Buffer>;
  close(): Promise<void>;
}
interface Browser {
  newContext(o: object): Promise<{ newPage(): Promise<Page>; close(): Promise<void> }>;
  close(): Promise<void>;
}

/** The local server for the still's page, MapLibre's files and the bundled pack protocol. */
async function serveStillFiles(dist: string, protocol: string) {
  const server = createServer((req, res) => {
    if (req.url === '/pack-protocol.mjs') {
      res.writeHead(200, { 'content-type': 'text/javascript' }).end(protocol);
      return;
    }
    const file = FILES[req.url ?? ''];
    if (!file) {
      res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
      return;
    }
    res.writeHead(200, { 'content-type': file[1] }).end(readFileSync(join(dist, file[0])));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
  return { server, origin };
}

/**
 * Opens Chromium (WebGL on SwiftShader) and a local server for MapLibre's files; `still` draws a
 * style and returns its picture (PNG, or JPEG at `quality`). Close it when done.
 */
export async function openStills() {
  const load = createRequire(join(WEB, 'package.json'));
  const dist = join(load.resolve('maplibre-gl/package.json'), '..', 'dist');
  const protocol = await bundleProtocol(load);
  const { server, origin } = await serveStillFiles(dist, protocol);
  const playwright = load(['play', 'wright'].join('')) as {
    chromium: { launch(o: object): Promise<Browser> };
  };
  // The tile hosts go out through the session's proxy when there is one.
  const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
  const browser = await playwright.chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    ...(proxy ? { proxy: { server: proxy, bypass: '127.0.0.1,localhost' } } : {}),
  });
  return {
    async still(style: MapStyle, view: StillView, quality?: number): Promise<Buffer> {
      const context = await browser.newContext({
        viewport: { width: view.width, height: view.height },
        deviceScaleFactor: view.scale ?? 1,
      });
      try {
        const page = await context.newPage();
        await page.goto(origin);
        await page.waitForFunction('typeof window.draw === "function"');
        const failed = await page.evaluate<string[]>(
          `window.draw(${JSON.stringify(style)}, ${JSON.stringify(view)})`,
        );
        if (failed.length) console.warn(`${style.name}: ${[...new Set(failed)].join('; ')}`);
        return await page.screenshot(
          quality === undefined ? { type: 'png' } : { type: 'jpeg', quality },
        );
      } finally {
        await context.close();
      }
    },
    async close() {
      await browser.close();
      server.close();
    },
  };
}
