import { fakeForegroundService } from '../../test-utils/fakeForegroundService';
import { RADIO_LINK_TASK, withHeadlessKeepAlive } from '../headlessKeepAlive';

type HeadlessTask = (data: unknown) => Promise<void>;

/** AppRegistry's headless tasks; `run` starts one as React Native does when the service asks. */
function fakeRegistry() {
  const providers = new Map<string, () => HeadlessTask>();
  return {
    providers,
    registerHeadlessTask(key: string, provider: () => HeadlessTask) {
      providers.set(key, provider);
    },
    /** Starts the task; `finished` turns true when React Native would call notifyTaskFinished. */
    run(key: string) {
      const task = { finished: false };
      const provider = providers.get(key);
      if (!provider) throw new Error(`No task registered for key ${key}`);
      void provider()({}).then(() => {
        task.finished = true;
      });
      return task;
    },
  };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

function setUp() {
  const service = fakeForegroundService();
  const registry = fakeRegistry();
  const keptAlive = withHeadlessKeepAlive(service, registry);
  return { service, registry, keptAlive };
}

describe('withHeadlessKeepAlive (Android JS timers with the screen off)', () => {
  it('registers the task once and hands its key to the service on every start', () => {
    const { service, registry, keptAlive } = setUp();
    expect([...registry.providers.keys()]).toEqual([RADIO_LINK_TASK]);

    expect(keptAlive.start()).toBe(true);
    keptAlive.start();
    expect(service.taskKeys).toEqual([RADIO_LINK_TASK, RADIO_LINK_TASK]);
  });

  it('keeps the task open while the service runs and finishes it on stop', async () => {
    const { service, registry, keptAlive } = setUp();
    keptAlive.start();
    const task = registry.run(RADIO_LINK_TASK);
    await settle();
    expect(task.finished).toBe(false);
    expect(keptAlive.isRunning()).toBe(true);

    keptAlive.stop();
    await settle();
    expect(task.finished).toBe(true);
    expect(service.running).toBe(false);
  });

  it('a new task finishes one the service left open (Android stopped the service itself)', async () => {
    const { service, registry, keptAlive } = setUp();
    keptAlive.start();
    const first = registry.run(RADIO_LINK_TASK);
    service.refuseLater();
    expect(keptAlive.isRunning()).toBe(false);

    keptAlive.start();
    const second = registry.run(RADIO_LINK_TASK);
    await settle();
    expect(first.finished).toBe(true);
    expect(second.finished).toBe(false);
  });

  it('passes on a refused start, and stop without a task is harmless', () => {
    const { service, keptAlive } = setUp();
    service.refuse = true;
    expect(keptAlive.start()).toBe(false);
    expect(() => keptAlive.stop()).not.toThrow();
  });
});
