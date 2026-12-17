// The USGS tile fetcher: its rate, its retries and its timeout (no network, no database).
import { TILE_FETCH_POLICY } from '@huntclub/shared';
import { politeTileFetcher } from '../mapPackBuilder';

const response = (status: number) => ({
  status,
  arrayBuffer: async () => new Uint8Array([1, 2]).buffer,
});

it('retries 429/5xx with backoff, gives null for 404 and fails on other errors', async () => {
  const statuses = [503, 429, 200, 404, 400];
  const sleeps: number[] = [];
  const fetchTile = politeTileFetcher({
    fetch: async () => response(statuses.shift()!),
    userAgent: 'test',
    sleep: async (ms) => void sleeps.push(ms),
    now: () => 0,
  });
  expect(await fetchTile('a')).toEqual(new Uint8Array([1, 2]));
  expect(sleeps.filter((ms) => ms >= TILE_FETCH_POLICY.backoffMs)).toEqual([
    TILE_FETCH_POLICY.backoffMs,
    TILE_FETCH_POLICY.backoffMs * 2,
  ]);
  expect(await fetchTile('b')).toBeNull();
  await expect(fetchTile('c')).rejects.toThrow('USGS tiles could not be fetched (400)');
});

it(`starts at most ${TILE_FETCH_POLICY.perSecond} requests per second and sends its user agent`, async () => {
  let clock = 0;
  const starts: number[] = [];
  const agents: string[] = [];
  const fetchTile = politeTileFetcher({
    fetch: async (_url, init) => {
      starts.push(clock);
      agents.push(init.headers['user-agent']!);
      return response(200);
    },
    userAgent: 'HuntClubMesh-MapPacks/1.0',
    sleep: async (ms) => void (clock += ms),
    now: () => clock,
  });
  for (let i = 0; i < 9; i++) await fetchTile(String(i));
  expect(starts[8]! - starts[0]!).toBeGreaterThanOrEqual(1000);
  expect(new Set(agents)).toEqual(new Set(['HuntClubMesh-MapPacks/1.0']));
});

it('abandons a request with no answer in time and retries it as a network error', async () => {
  const signals: AbortSignal[] = [];
  const fetchTile = politeTileFetcher({
    // The first request never answers until its signal gives up; the retry answers.
    fetch: (_url, init) => {
      signals.push(init.signal);
      if (signals.length > 1) return Promise.resolve(response(200));
      return new Promise((_, reject) =>
        init.signal.addEventListener('abort', () => reject(new Error('no answer'))),
      );
    },
    userAgent: 'test',
    sleep: async () => undefined,
    now: () => 0,
    timeoutMs: 20,
  });
  expect(await fetchTile('a')).toEqual(new Uint8Array([1, 2]));
  expect(signals).toHaveLength(2);
  expect(signals[0]!.aborted).toBe(true);
});

it('waits on the real clock by default, and gives up on a network error after its retries', async () => {
  jest.useFakeTimers();
  const fetch = jest.fn(async () => {
    throw new Error('offline');
  });
  const fetchTile = politeTileFetcher({ fetch, userAgent: 'test' });
  const failed = expect(fetchTile('a')).rejects.toThrow(
    'USGS tiles could not be fetched (network)',
  );
  await jest.runAllTimersAsync();
  await failed;
  expect(fetch).toHaveBeenCalledTimes(TILE_FETCH_POLICY.retries + 1);
  jest.useRealTimers();
});
