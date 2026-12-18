// The local servers the browser checks run on (site/scripts/serveSite.ts, web/scripts/kitServer.ts):
// listening on this machine only, at the origin pages are opened from.
import type { Server } from 'node:http';

/** Listens on 127.0.0.1 (on `port`, or one the system picks for 0) and answers the origin. */
export function listenLocal(server: Server, port = 0): Promise<{ server: Server; origin: string }> {
  return new Promise((done) =>
    server.listen(port, '127.0.0.1', () => {
      const address = server.address();
      const bound = typeof address === 'object' && address ? address.port : port;
      done({ server, origin: `http://127.0.0.1:${bound}` });
    }),
  );
}
