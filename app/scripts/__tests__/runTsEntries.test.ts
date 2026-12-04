// The app's scripts the workflows run with scripts/run-ts.mjs (esbuild for plain node, not Metro)
// must import only pure modules: no React Native and no asset files such as the fonts. A stray
// import of app UI code (theme, components) fails the screenshot workflow on the runner, so bundle
// each entry here the same way, through run-ts.mjs itself.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const APP = join(__dirname, '..', '..');
const REPO = join(APP, '..');
const WORKFLOWS = join(REPO, '.github', 'workflows');
const RUN_TS = join(REPO, 'scripts', 'run-ts.mjs');

/** Every `run-ts.mjs scripts/<entry>.ts` a workflow runs that is one of the app's scripts. */
const entries = [
  ...new Set(
    readdirSync(WORKFLOWS)
      .filter((name) => /\.ya?ml$/.test(name))
      .flatMap((name) => [
        ...readFileSync(join(WORKFLOWS, name), 'utf8').matchAll(
          /run-ts\.mjs (scripts\/[\w-]+\.ts)/g,
        ),
      ])
      .map((match) => match[1]!)
      .filter((entry) => existsSync(join(APP, entry))),
  ),
];

it("finds the screenshot workflow's entries", () => {
  expect(entries).toEqual(
    expect.arrayContaining(['scripts/android-screenshots.ts', 'scripts/avd-frame.ts']),
  );
});

it.each(entries)(
  '%s bundles for plain node',
  (entry) => {
    const result = spawnSync(process.execPath, [RUN_TS, '--bundle-only', entry], {
      cwd: APP,
      encoding: 'utf8',
    });
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
  },
  60_000,
);
