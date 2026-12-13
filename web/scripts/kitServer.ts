// The kit build (dist-kit) served as CloudFront serves the admin: under ADMIN_PATH, gzipped
// where the browser accepts it (CloudFront compresses text), with the real security headers (infra/src/security-headers.ts), and the committed sample pack answered
// with range requests at the demo club's key and the public sample key (any other pack is a 404). Used by the browser
// checks: shoot.ts (pages) and ui-check.ts (the UI kit's primitives).
import { MAP_PACKS_PREFIX, mapPackPath } from '@huntclub/shared';
import { ADMIN_PATH } from '@huntclub/shared/app';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { createGzip } from 'node:zlib';
import { contentSecurityPolicy, PERMISSIONS_POLICY } from '../../infra/src/security-headers';
import { SAMPLE_PACK, samplePack } from '@huntclub/shared/sample';
import { sampleData } from '../src/testing/fakeClubApi';
import { samplePackFile } from './samplePackFile';

/** The kit build, from web/ (where the scripts run). */
export const KIT_DIST = (web = process.cwd()) => resolve(web, 'dist-kit');

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  // MapLibre's own worker (setWorkerUrl): a module, refused under nosniff as anything else.
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.json': 'application/json',
};

/** The types CloudFront compresses. */
const COMPRESSED = /^(text\/|application\/json|image\/svg)/;

/** The sample pack, whole or the range asked for: CloudFront answers a range of an S3 object with 206. */
function servePack(req: IncomingMessage, res: ServerResponse, archive: Buffer) {
  const [, from, to] = /bytes=(\d+)-(\d+)/.exec(req.headers.range ?? '')?.map(Number) ?? [];
  res.setHeader('Content-Type', 'application/octet-stream');
  if (from === undefined || to === undefined) return void res.end(archive);
  const end = Math.min(to, archive.length - 1);
  res.statusCode = 206;
  res.setHeader('Content-Range', `bytes ${from}-${end}/${archive.length}`);
  res.end(archive.subarray(from, end + 1));
}

/** Serves the kit build at a local origin (on `port`, or one the system picks). */
export function serveKit(
  web = process.cwd(),
  port = 0,
): Promise<{ server: Server; origin: string }> {
  const dist = KIT_DIST(web);
  if (!existsSync(join(dist, 'index.html')))
    throw new Error('Build the kit first: npm run build:kit');
  const packArchive = readFileSync(samplePackFile(web));
  const csp = contentSecurityPolicy({ name: 'dev' });
  const packPaths = [samplePack(sampleData().club!.id), SAMPLE_PACK].map(mapPackPath);
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (packPaths.includes(url.pathname)) return servePack(req, res, packArchive);
    // Any other pack is missing, and answers 404 as CloudFront does for a missing object (never
    // the admin's index.html, which the reader would take for a broken archive).
    if (url.pathname.startsWith(mapPackPath({ s3Key: MAP_PACKS_PREFIX }))) {
      res.statusCode = 404;
      return void res.end();
    }
    let file = url.pathname.startsWith(ADMIN_PATH)
      ? join(dist, url.pathname.slice(ADMIN_PATH.length))
      : join(dist, url.pathname);
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html');
    res.setHeader('Content-Security-Policy', csp);
    res.setHeader(PERMISSIONS_POLICY.header, PERMISSIONS_POLICY.value);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    res.setHeader('Content-Type', type);
    // Text is compressed, as CloudFront compresses it: slow-network checks see real sizes.
    if (COMPRESSED.test(type) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      res.setHeader('Content-Encoding', 'gzip');
      return void createReadStream(file).pipe(createGzip()).pipe(res);
    }
    createReadStream(file).pipe(res);
  });
  return new Promise((done) =>
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      const bound = typeof address === 'object' && address ? address.port : port;
      done({ server, origin: `http://127.0.0.1:${bound}` });
    }),
  );
}
