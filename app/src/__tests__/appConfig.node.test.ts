import { APP_LINK_PATHS, APPLE_TEAM_ID, WEB_DOMAINS } from '@huntclub/shared/app';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { BLUETOOTH_PERMISSION_COPY_BY_OS } from '../permissions/bluetooth';
import { CAMERA_PERMISSION_COPY } from '../permissions/camera';
import { LOCATION_PERMISSION_COPY } from '../permissions/location';
import {
  PERMISSION_FIXES,
  PERMISSION_REASONS,
  PRECISE_LOCATION_PURPOSE_KEY,
} from '../permissions/reasons';

jest.mock(
  '@maplibre/maplibre-react-native',
  () => jest.requireActual('../test-utils/fakeMapLibre').fakeMapLibreModule,
);
jest.mock(
  'react-native-ble-manager',
  () => jest.requireActual('../test-utils/fakeBleManager').fakeBleManagerModule,
);
jest.mock('expo-camera', () => ({ Camera: {} }));

/** `expr` (an expression over the config `m.default`), evaluated in a plain Node process. */
function inPlainNode(expr: string): unknown {
  const script = `const m = await import('./app.config.ts'); process.stdout.write(JSON.stringify(${expr}));`;
  return JSON.parse(
    execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      cwd: resolve(__dirname, '../..'),
      encoding: 'utf8',
      env: { ...process.env, NODE_OPTIONS: '' },
    }),
  );
}

/**
 * `expo prebuild` and `expo config` load app.config.ts with plain Node ESM (type stripping,
 * no bundler), so every module it reaches, including @huntclub/design and @huntclub/shared,
 * must resolve there: relative imports need their `.ts` extension. Jest's own resolver would
 * hide a missing one, so this loads the config in a separate, plain Node process.
 */
describe('app.config.ts in plain Node', () => {
  it('loads and names the app', () => {
    expect(inPlainNode('m.default.name')).toEqual(expect.any(String));
  }, 60_000);

  it('claims the join links on both platforms, on every web domain (owner bug 2026-12-05)', () => {
    const out = inPlainNode(
      '{ ios: m.default.ios.associatedDomains, android: m.default.android.intentFilters }',
    ) as { ios: unknown; android: unknown };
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

  it('gives each permission reason one source: the iOS prompt and the in-app explanation', () => {
    const out = inPlainNode(
      '{ location: m.default.ios.infoPlist.NSLocationWhenInUseUsageDescription, plugins: m.default.plugins }',
    ) as { location: string; plugins: unknown[] };
    const options = (name: string) =>
      (
        out.plugins.find((p) => Array.isArray(p) && p[0] === name) as [
          string,
          Record<string, string>,
        ]
      )[1];

    expect(out.location).toBe(PERMISSION_REASONS.location);
    // M2(c): said before the first location prompt, on iOS and Android alike.
    expect(PERMISSION_REASONS.location).toContain(
      'Your club admin chooses whether checked-in members share an exact spot or only their zone.',
    );
    expect(options('react-native-ble-manager').bluetoothAlwaysPermission).toBe(
      PERMISSION_REASONS.bluetooth,
    );
    expect(options('expo-camera').cameraPermission).toBe(PERMISSION_REASONS.camera);

    expect(LOCATION_PERMISSION_COPY.askBody).toBe(PERMISSION_REASONS.location);
    expect(CAMERA_PERMISSION_COPY.askBody).toBe(PERMISSION_REASONS.camera);
    expect(BLUETOOTH_PERMISSION_COPY_BY_OS.ios.askBody).toBe(PERMISSION_REASONS.bluetooth);
    expect(
      BLUETOOTH_PERMISSION_COPY_BY_OS.android.askBody.startsWith(PERMISSION_REASONS.bluetooth),
    ).toBe(true);
  }, 60_000);

  it('words the iOS one-time precise location prompt from the same source', () => {
    expect(
      inPlainNode('m.default.ios.infoPlist.NSLocationTemporaryUsageDescriptionDictionary'),
    ).toEqual({ [PRECISE_LOCATION_PURPOSE_KEY]: PERMISSION_FIXES.precise.purpose });
  }, 60_000);

  it('declares the iOS privacy manifest: no tracking, true API reasons, the label data types', () => {
    const manifest = inPlainNode('m.default.ios.privacyManifests') as {
      NSPrivacyTracking: boolean;
      NSPrivacyAccessedAPITypes: {
        NSPrivacyAccessedAPIType: string;
        NSPrivacyAccessedAPITypeReasons: string[];
      }[];
      NSPrivacyCollectedDataTypes: {
        NSPrivacyCollectedDataType: string;
        NSPrivacyCollectedDataTypeLinked: boolean;
        NSPrivacyCollectedDataTypeTracking: boolean;
      }[];
    };
    expect(manifest.NSPrivacyTracking).toBe(false);
    expect(
      Object.fromEntries(
        manifest.NSPrivacyAccessedAPITypes.map((t) => [
          t.NSPrivacyAccessedAPIType.replace('NSPrivacyAccessedAPICategory', ''),
          t.NSPrivacyAccessedAPITypeReasons,
        ]),
      ),
    ).toEqual({
      UserDefaults: ['CA92.1'],
      FileTimestamp: ['C617.1'],
      SystemBootTime: ['35F9.1'],
      DiskSpace: ['E174.1'],
    });
    // docs/APP_PRIVACY_LABEL.md: everything linked to the account but crash data; none tracks.
    expect(
      Object.fromEntries(
        manifest.NSPrivacyCollectedDataTypes.map((t) => [
          t.NSPrivacyCollectedDataType.replace('NSPrivacyCollectedDataType', ''),
          t.NSPrivacyCollectedDataTypeLinked,
        ]),
      ),
    ).toEqual({
      EmailAddress: true,
      Name: true,
      UserID: true,
      PreciseLocation: true,
      OtherUserContent: true,
      PurchaseHistory: true,
      CrashData: false,
    });
    expect(
      manifest.NSPrivacyCollectedDataTypes.every((t) => !t.NSPrivacyCollectedDataTypeTracking),
    ).toBe(true);
  }, 60_000);

  it("keeps eas.json's Apple Team ID equal to the shared one the AASA file names", () => {
    const eas = JSON.parse(readFileSync(resolve(__dirname, '../../eas.json'), 'utf8'));
    expect(eas.submit.production.ios.appleTeamId).toBe(APPLE_TEAM_ID);
  });
});
