// @vitest-environment node
// The listening both local servers share (scripts/localServer.ts): this machine only, on the
// port asked for or one the system picks, answering the origin pages are opened from.
import { createServer, type Server } from 'node:http';
import { listenLocal } from '../../../scripts/localServer';

const servers: Server[] = [];
const listening = async (port?: number) => {
  const answer = await listenLocal(
    createServer((_, res) => res.end('ok')),
    port,
  );
  servers.push(answer.server);
  return answer;
};
afterEach(() => servers.splice(0).forEach((server) => server.close()));

it('picks a free port when none is asked for, and answers at its origin', async () => {
  const { server, origin } = await listening();
  const address = server.address();
  expect(typeof address === 'object' && address?.address).toBe('127.0.0.1');
  expect(origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
  expect(origin).not.toBe('http://127.0.0.1:0');
  expect(await (await fetch(origin)).text()).toBe('ok');
});

it('listens on the port asked for', async () => {
  const { origin: picked, server } = await listening();
  const port = Number(new URL(picked).port);
  await new Promise((closed) => server.close(closed));
  servers.splice(0);
  expect((await listening(port)).origin).toBe(`http://127.0.0.1:${port}`);
});
