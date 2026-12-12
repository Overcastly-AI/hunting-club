// SEC-015: a production (release) bundle has __DEV__ false, and then screenshot mode is off even
// when the bundle was built with EXPO_PUBLIC_SCREENSHOT_MODE=1: ./mode (its sample data and the
// entitlement key it trusts) is never loaded. A dev bundle with the flag is the only way in.
const SENTINEL = { screenshot: true };

const global = globalThis as unknown as { __DEV__: boolean };

function loadGate(dev: boolean, flag: string | undefined) {
  const startScreenshotMode = jest.fn(() => SENTINEL);
  const savedDev = global.__DEV__;
  const savedFlag = process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
  global.__DEV__ = dev;
  if (flag === undefined) delete process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
  else process.env.EXPO_PUBLIC_SCREENSHOT_MODE = flag;
  try {
    let mode: unknown;
    jest.isolateModules(() => {
      jest.doMock('../mode', () => ({ startScreenshotMode }));
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- a fresh copy of the gate per case
      mode = (require('../index') as typeof import('../index')).screenshotMode;
    });
    return { mode, startScreenshotMode };
  } finally {
    global.__DEV__ = savedDev;
    if (savedFlag === undefined) delete process.env.EXPO_PUBLIC_SCREENSHOT_MODE;
    else process.env.EXPO_PUBLIC_SCREENSHOT_MODE = savedFlag;
    jest.dontMock('../mode');
  }
}

describe('screenshot mode in a production build', () => {
  it.each([['1'], [undefined]])('is off with the flag %s and never loads ./mode', (flag) => {
    const { mode, startScreenshotMode } = loadGate(false, flag);
    expect(mode).toBeNull();
    expect(startScreenshotMode).not.toHaveBeenCalled();
  });

  it('turns on only in a dev build with the flag (the gate is not vacuous)', () => {
    expect(loadGate(true, '1').mode).toBe(SENTINEL);
    expect(loadGate(true, undefined).mode).toBeNull();
    expect(loadGate(true, 'true').mode).toBeNull();
  });
});
