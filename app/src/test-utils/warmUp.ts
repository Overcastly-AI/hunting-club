/**
 * Before a test file's tests: draws a screen once and takes it down. The first drawing in a file
 * runs the screen's code for the first time in that file's fresh module registry (React Native's
 * lazy modules loaded, the renderer's code run cold): about a second in a full app run, several
 * on a loaded CI machine. Here it lands in this hook's own timeout, not in whichever test comes
 * first (as jest.setup.ts loads Modal outside every test's timeout).
 */
export function warmUpHooks(draw: () => Promise<{ unmount: () => unknown }>) {
  beforeAll(async () => {
    const { unmount } = await draw();
    await unmount();
  });
}
