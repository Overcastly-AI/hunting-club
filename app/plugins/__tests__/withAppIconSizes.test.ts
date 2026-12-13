import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Mod = (cfg: { modRequest: Record<string, string> }) => Promise<unknown>;
const mods: [string, Mod][] = [];
jest.mock('expo/config-plugins', () => ({
  withDangerousMod: (config: object, [platform, mod]: [string, Mod]) => {
    mods.push([platform, mod]);
    return config;
  },
}));

// The plugin is CommonJS, as Expo loads it.
const withAppIconSizes =
  jest.requireActual<(config: object, props: object) => object>('../withAppIconSizes');

const PROPS = {
  ios: {
    dir: 'ios-icons',
    slots: [
      { points: 20, scale: 2, file: 'small-40.png' },
      { points: 40, scale: 1, file: 'small-40.png' },
      { points: 60, scale: 3, file: 'large-180.png' },
    ],
  },
  android: { dir: 'android-icons', foregrounds: [{ density: 'mdpi', file: 'fg-mdpi.png' }] },
};

const roots: string[] = [];
afterAll(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

/** A project with the masters in assets/ and Expo's native output in `native`. */
function project() {
  const root = mkdtempSync(join(tmpdir(), 'hc-icons-'));
  roots.push(root);
  const native = join(root, 'native');
  for (const [dir, files] of [
    ['ios-icons', ['small-40.png', 'large-180.png']],
    ['android-icons', ['fg-mdpi.png']],
  ] as const) {
    mkdirSync(join(root, 'assets', dir), { recursive: true });
    for (const file of files) writeFileSync(join(root, 'assets', dir, file), file);
  }
  const set = join(native, 'App', 'Images.xcassets', 'AppIcon.appiconset');
  mkdirSync(set, { recursive: true });
  const store = { filename: 'App-Icon-1024x1024@1x.png', idiom: 'universal', size: '1024x1024' };
  const old = { ...store, filename: 'old.png', scale: '2x' };
  writeFileSync(join(set, 'Contents.json'), JSON.stringify({ images: [old, store] }));
  const mipmap = join(native, 'app', 'src', 'main', 'res', 'mipmap-mdpi');
  mkdirSync(mipmap, { recursive: true });
  writeFileSync(join(mipmap, 'ic_launcher_foreground.webp'), 'expo');
  return { root, native, set, mipmap, store };
}

it('adds every iOS slot from its master and swaps in the small Android foregrounds', async () => {
  mods.length = 0;
  const config = { name: 'app' };
  expect(withAppIconSizes(config, PROPS)).toBe(config);
  expect(mods.map(([platform]) => platform)).toEqual(['ios', 'android']);
  const { root, native, set, mipmap, store } = project();
  const modRequest = { projectRoot: root, platformProjectRoot: native, projectName: 'App' };
  for (const [, mod] of mods) await mod({ modRequest });

  const contents = JSON.parse(readFileSync(join(set, 'Contents.json'), 'utf8')) as {
    images: object[];
  };
  expect(contents.images).toEqual([
    { filename: 'small-40.png', idiom: 'universal', platform: 'ios', scale: '2x', size: '20x20' },
    { filename: 'small-40.png', idiom: 'universal', platform: 'ios', scale: '1x', size: '40x40' },
    { filename: 'large-180.png', idiom: 'universal', platform: 'ios', scale: '3x', size: '60x60' },
    store,
  ]);
  expect(readFileSync(join(set, 'large-180.png'), 'utf8')).toBe('large-180.png');
  expect(readdirSync(mipmap)).toEqual(['ic_launcher_foreground.png']);
  expect(readFileSync(join(mipmap, 'ic_launcher_foreground.png'), 'utf8')).toBe('fg-mdpi.png');
});
