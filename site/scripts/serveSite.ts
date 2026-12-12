// The built site (site/dist) served as CloudFront serves it: each page's index.html under its
// path, a missing file a 404, every answer under the real Content-Security-Policy
// (infra/src/security-headers.ts). Used by the browser checks: shoot.mjs (screenshots and
// checks) and the end-to-end job tests (e2e/).
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { extname, join } from 'node:path';
import { contentSecurityPolicy } from '../../infra/src/security-headers';

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
};

/** Serves the site build (`dist`) at a local origin (on `port`, or one the system picks). */
export function serveSite(dist: string, port = 0): Promise<{ server: Server; origin: string }> {
  if (!existsSync(join(dist, 'index.html')))
    throw new Error('Build the site first: npm run build -w @huntclub/site');
  const csp = contentSecurityPolicy({ name: 'dev' });
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    let file = join(dist, path);
    if (!extname(path)) file = join(dist, path, 'index.html');
    if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      return void res.end();
    }
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'content-security-policy': csp,
    });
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
