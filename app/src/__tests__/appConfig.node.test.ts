import { APP_LINK_PATHS, APPLE_TEAM_ID, WEB_DOMAINS } from '@huntclub/shared/app';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * `expo prebuild` and `expo config` load app.config.ts with plain Node ESM (type stripping,
 * no bundler), so every module it reaches, including @huntclub/design and @huntclub/shared,
 * must resolve there: relative imports need their `.ts` extension. Jest's own resolver would
 * hide a missing one, so this loads the config in a separate, plain Node process.
 */
describe('app.config.ts in plain Node', () => {
  it('loads and names the app', () => {
    const script =
      "const m = await import('./app.config.ts'); process.stdout.write(JSON.stringify(m.default.name));";
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: resolve(__dirname, '../..'),
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: '' },
    });
    expect(JSON.parse(out)).toEqual(expect.any(String));
  }, 60_000);

  it('claims the join links on both platforms, on every web domain (owner bug 2026-12-05)', () => {
    const script =
      "const m = await import('./app.config.ts'); process.stdout.write(JSON.stringify({ ios: m.default.ios.associatedDomains, android: m.default.android.intentFilters }));";
    const out = JSON.parse(
      execFileSync(process.execPath, ['--input-type=module', '-e', script], {
        cwd: resolve(__dirname, '../..'),
        encoding: 'utf8',
        env: { ...process.env, NODE_OPTIONS: '' },
      }),
    );
    const hosts = Object.values(WEB_DOMAINS);
    expect(out.ios).toEqual(hosts.map((host) => `applinks:${host}`));
    expect(out.android).toEqual([
      expect.objectContaining({
        action: 'VIEW',
        autoVerify: true,
        data: hosts.flatMap((host) =>
          APP_LINK_PATHS.map((pathPrefix) => ({ scheme: 'https', host, pathPrefix })),
        ),
      }),
    ]);
  }, 60_000);

  it("keeps eas.json's Apple Team ID equal to the shared one the AASA file names", () => {
    const eas = JSON.parse(readFileSync(resolve(__dirname, '../../eas.json'), 'utf8'));
    expect(eas.submit.production.ios.appleTeamId).toBe(APPLE_TEAM_ID);
  });
});
