import {
  APP_ID,
  APP_LINK_PATHS,
  APP_NAME,
  APPLE_TEAM_ID,
  JOIN_PATH,
  URL_SCHEME,
  WEB_DOMAINS,
} from '@huntclub/shared/app';
import { SECURE_KEYS } from '@huntclub/shared';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { MAIL_SCHEME } from '../about/mailScheme';
import { DATABASE_NAME } from '../db';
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
    expect(inPlainNode('m.default.name')).toBe(APP_NAME);
  }, 60_000);

  it('keeps the phone database and keystore out of Google backup (chat, check-ins, roster)', () => {
    // Expo leaves android:allowBackup on by default. iOS keeps the database off iCloud backup
    // at startup instead (db/backup.ts): a file flag no config can set.
    expect(inPlainNode('m.default.android.allowBackup')).toBe(false);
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
});

describe('app.config.ts in plain Node', () => {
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
});

describe('app.config.ts in plain Node', () => {
  it('lets Send feedback ask for the mail app on iOS and Android alike', () => {
    const out = inPlainNode(
      '{ ios: m.default.ios.infoPlist.LSApplicationQueriesSchemes, plugins: m.default.plugins }',
    ) as { ios: string[]; plugins: unknown[] };
    expect(out.ios).toEqual([MAIL_SCHEME]);
    expect(out.plugins).toContainEqual(['./plugins/withMailQuery', { scheme: MAIL_SCHEME }]);
    // The Android manifest's <queries>: the SENDTO mail intent, declared once however often run.
    const { addMailQuery } = jest.requireActual<{
      addMailQuery: (manifest: Record<string, unknown>, scheme: string) => unknown;
    }>('../../plugins/withMailQuery');
    const manifest = {};
    addMailQuery(manifest, MAIL_SCHEME);
    expect(addMailQuery(manifest, MAIL_SCHEME)).toEqual({
      queries: [
        {
          intent: [
            {
              action: [{ $: { 'android:name': 'android.intent.action.SENDTO' } }],
              data: [{ $: { 'android:scheme': MAIL_SCHEME } }],
            },
          ],
        },
      ],
    });
  }, 60_000);

  it('words the iOS one-time precise location prompt from the same source', () => {
    expect(
      inPlainNode('m.default.ios.infoPlist.NSLocationTemporaryUsageDescriptionDictionary'),
    ).toEqual({ [PRECISE_LOCATION_PURPOSE_KEY]: PERMISSION_FIXES.precise.purpose });
  }, 60_000);
});

/** The iOS privacy manifest as Expo reads app.config.ts. */
interface PrivacyManifest {
  NSPrivacyTracking: boolean;
  NSPrivacyAccessedAPITypes: {
    NSPrivacyAccessedAPIType: string;
    NSPrivacyAccessedAPITypeReasons: string[];
  }[];
  NSPrivacyCollectedDataTypes: {
    NSPrivacyCollectedDataType: string;
    NSPrivacyCollectedDataTypeLinked: boolean;
    NSPrivacyCollectedDataTypeTracking: boolean;
    NSPrivacyCollectedDataTypePurposes: string[];
  }[];
}
const privacyManifest = () => inPlainNode('m.default.ios.privacyManifests') as PrivacyManifest;

describe('app.config.ts in plain Node', () => {
  it('declares the iOS privacy manifest: no tracking, true API reasons', () => {
    const manifest = privacyManifest();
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
  }, 60_000);

  it('declares the label data types, linked and with their purpose, none tracking', () => {
    const types = privacyManifest().NSPrivacyCollectedDataTypes;
    // docs/APP_PRIVACY_LABEL.md: linked to the account (all but crash data), and the purpose:
    // usage counts are analytics, everything else is for the app to work.
    expect(
      Object.fromEntries(
        types.map((t) => [
          t.NSPrivacyCollectedDataType.replace('NSPrivacyCollectedDataType', ''),
          [
            t.NSPrivacyCollectedDataTypeLinked,
            ...t.NSPrivacyCollectedDataTypePurposes.map((p) =>
              p.replace('NSPrivacyCollectedDataTypePurpose', ''),
            ),
          ],
        ]),
      ),
    ).toEqual({
      EmailAddress: [true, 'AppFunctionality'],
      Name: [true, 'AppFunctionality'],
      UserID: [true, 'AppFunctionality'],
      PreciseLocation: [true, 'AppFunctionality'],
      OtherUserContent: [true, 'AppFunctionality'],
      PurchaseHistory: [true, 'AppFunctionality'],
      CrashData: [false, 'AppFunctionality'],
      ProductInteraction: [true, 'Analytics'],
    });
    expect(types.every((t) => !t.NSPrivacyCollectedDataTypeTracking)).toBe(true);
  }, 60_000);
});

describe('app.config.ts in plain Node', () => {
  it("keeps eas.json's Apple Team ID equal to the shared one the AASA file names", () => {
    const eas = JSON.parse(readFileSync(resolve(__dirname, '../../eas.json'), 'utf8'));
    expect(eas.submit.production.ios.appleTeamId).toBe(APPLE_TEAM_ID);
  });
});

// The rename to Overcastly (owner decision 2026-12-11) changes only what people see. An installed
// app upgrades in place only if these stay as they were: the same app on both stores, its deep
// links, its database file and its keychain and keystore entries (sessions, party and club keys).
// Pinned values on purpose: a change here strands every installed phone.
describe('upgrade safety: identifiers and stored-data keys unchanged by the rename', () => {
  it('keeps the bundle ID, package, URL scheme, EAS slug and Apple team', () => {
    expect([APP_ID, URL_SCHEME, APPLE_TEAM_ID]).toEqual([
      'com.overcastly.huntclub',
      'huntclub',
      'VTSPGBF47F',
    ]);
    expect(
      inPlainNode(
        '[m.default.slug, m.default.scheme, m.default.ios.bundleIdentifier, m.default.android.package]',
      ),
    ).toEqual(['hunt-club-mesh', 'huntclub', 'com.overcastly.huntclub', 'com.overcastly.huntclub']);
  });

  it('keeps the join links and web domain', () => {
    expect(JOIN_PATH).toBe('/join');
    expect(WEB_DOMAINS).toEqual({ dev: 'huntclub-dev.jaycobjones.com' });
  });

  it('keeps the database file and every keychain and keystore key', () => {
    expect(DATABASE_NAME).toBe('huntclub.db');
    expect(SECURE_KEYS).toEqual({
      partyJoinLink: 'party.joinLink',
      clubAuthTokens: 'club.authTokens',
      clubJoinLinks: 'club.joinLinks',
      legacyClubJoinLink: 'club.joinLink',
      clubAdminKeys: 'club.adminKeys',
      clubKeyChanges: 'club.keyChanges',
      webClubRefreshToken: 'huntclub.club.refreshToken',
    });
    expect(PRECISE_LOCATION_PURPOSE_KEY).toBe('PinYourSpot');
  });
});
