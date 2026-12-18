import { buildVersion } from '../../build-version';
import { BUILD_VERSION_FILE, BUILD_VERSION_URL } from '@huntclub/shared/app';
import {
  BUILD_CHECK_MS,
  BUILD_ID_GLOBAL,
  newerBuildIsLive,
  watchForNewerBuild,
} from '../buildVersion';

const served = (body: unknown, ok = true) =>
  vi.fn(async () => ({ ok, json: async () => body }) as Response) as unknown as typeof fetch;

describe('newerBuildIsLive', () => {
  it('is true only when the server has another build', async () => {
    expect(await newerBuildIsLive('a', served({ buildId: 'b' }))).toBe(true);
    expect(await newerBuildIsLive('a', served({ buildId: 'a' }))).toBe(false);
  });

  it('asks for the version file past every cache', async () => {
    const fetchFn = served({ buildId: 'a' });
    await newerBuildIsLive('a', fetchFn);
    expect(fetchFn).toHaveBeenCalledWith(BUILD_VERSION_URL, { cache: 'no-store' });
    expect(BUILD_VERSION_URL).toBe('/app/version.json');
  });

  it.each([
    ['no build id in the bundle (dev, tests)', undefined, served({ buildId: 'b' })],
    ['no version file', 'a', served({}, false)],
    ['a bad body', 'a', served(null)],
    [
      'offline',
      'a',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof fetch,
    ],
  ])('is false with %s', async (_name, current, fetchFn) => {
    expect(await newerBuildIsLive(current, fetchFn)).toBe(false);
  });
});

describe('watchForNewerBuild (job X04: never a check on each page)', () => {
  afterEach(() => vi.useRealTimers());

  const settle = () => vi.advanceTimersByTimeAsync(0);
  const showTab = async (hidden: boolean) => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
  };

  it('checks on boot, every BUILD_CHECK_MS and when the tab comes back into view', async () => {
    vi.useFakeTimers();
    const fetchFn = served({ buildId: 'a' });
    const onNewer = vi.fn();
    const stop = watchForNewerBuild(onNewer, 'a', fetchFn);
    await settle();
    expect(fetchFn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(BUILD_CHECK_MS);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    await showTab(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    await showTab(false);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    stop();
    await vi.advanceTimersByTimeAsync(BUILD_CHECK_MS);
    await showTab(false);
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(onNewer).not.toHaveBeenCalled();
  });

  it('says so once a newer build is live, and stops checking', async () => {
    vi.useFakeTimers();
    const fetchFn = served({ buildId: 'b' });
    const onNewer = vi.fn();
    watchForNewerBuild(onNewer, 'a', fetchFn);
    await settle();
    expect(onNewer).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(BUILD_CHECK_MS);
    await showTab(false);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(onNewer).toHaveBeenCalledTimes(1);
  });
});

describe('buildVersion plugin', () => {
  it('defines the bundle id and writes the same id to the version file', () => {
    const plugin = buildVersion('build-1');
    const config = (plugin.config as () => { define: Record<string, string> })();
    expect(config.define[BUILD_ID_GLOBAL]).toBe(JSON.stringify('build-1'));
    const emitFile = vi.fn();
    (plugin.generateBundle as unknown as (this: { emitFile: typeof emitFile }) => void).call({
      emitFile,
    });
    expect(emitFile).toHaveBeenCalledWith({
      type: 'asset',
      fileName: BUILD_VERSION_FILE,
      source: JSON.stringify({ buildId: 'build-1' }),
    });
  });
});
