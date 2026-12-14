import { fakeAway } from '../../test-utils/fakeAway';
import { keptBackgroundLink } from '../backgroundLink';

/**
 * The native service: `refuse` makes Android refuse the next starts (a start from the background);
 * `refuseLater` stops it as the service does when Android refuses startForeground after start.
 */
function fakeService() {
  const service = {
    running: false,
    refuse: false,
    starts: 0,
    start() {
      service.starts += 1;
      if (service.refuse) return false;
      service.running = true;
      return true;
    },
    isRunning() {
      return service.running;
    },
    stop() {
      service.running = false;
    },
    refuseLater() {
      service.running = false;
    },
  };
  return service;
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

function setUp({ away = false, mayStart = true } = {}) {
  const service = fakeService();
  const appAway = fakeAway(away);
  const permission = { allowed: mayStart };
  const link = keptBackgroundLink({
    service,
    mayStart: async () => permission.allowed,
    away: appAway,
  });
  return { service, appAway, permission, link };
}

describe('keptBackgroundLink (Android foreground service)', () => {
  it('starts the service as soon as the app wants a link, while on screen', async () => {
    const { service, link } = setUp();
    link.start();
    await settle();
    expect(service.running).toBe(true);
  });

  it('never tries a start from the background; starts once the app is back on screen', async () => {
    const { service, appAway, link } = setUp({ away: true });
    link.start();
    await settle();
    expect(service.starts).toBe(0);

    appAway.set(false);
    await settle();
    expect(service.running).toBe(true);
  });

  it('retries a refused start when the app returns to the screen', async () => {
    const { service, appAway, link } = setUp();
    service.refuse = true;
    link.start();
    await settle();
    expect(service.running).toBe(false);

    service.refuse = false;
    appAway.set(true);
    appAway.set(false);
    await settle();
    expect(service.running).toBe(true);
  });

  it('starts again on return to the screen when Android refused it inside the service', async () => {
    const { service, appAway, link } = setUp();
    link.start();
    await settle();
    expect(service.starts).toBe(1);

    service.refuseLater();
    appAway.set(true);
    appAway.set(false);
    await settle();
    expect(service.starts).toBe(2);
    expect(service.running).toBe(true);
  });
});

describe('keptBackgroundLink (Android foreground service)', () => {
  it('Android 14+: no start without Nearby devices; starts once it is allowed again', async () => {
    const { service, appAway, permission, link } = setUp({ mayStart: false });
    link.start();
    await settle();
    expect(service.starts).toBe(0);

    permission.allowed = true;
    appAway.set(true);
    appAway.set(false);
    await settle();
    expect(service.running).toBe(true);
  });

  it('starts only once while running, and stops for good on stop', async () => {
    const { service, appAway, link } = setUp();
    link.start();
    link.start();
    await settle();
    expect(service.starts).toBe(1);

    link.stop();
    expect(service.running).toBe(false);
    appAway.set(true);
    appAway.set(false);
    await settle();
    expect(service.starts).toBe(1);
  });
});
