import type { ExpoConfig } from 'expo/config';

// Expo's config loader needs the explicit .ts extension.
import {
  PERMISSION_FIXES,
  PERMISSION_REASONS,
  PRECISE_LOCATION_PURPOSE_KEY,
} from './src/permissions/reasons.ts';
// Send feedback's mail app: asked for on iOS (LSApplicationQueriesSchemes) and Android (<queries>).
import { MAIL_SCHEME } from './src/about/mailScheme.ts';
// Constants-only subpath of the shared design tokens (Expo's config loader reads it).
import { colors } from '@huntclub/design/colors';
// The logo's per-size icons (Design's spec: 87 px and below from the small master).
import {
  ANDROID_ICON_DIR,
  ANDROID_SMALL_FOREGROUNDS,
  IOS_ICON_DIR,
  IOS_ICON_SLOTS,
  iosIconFile,
  iosSlotPx,
  SPLASH_COLORS,
} from '@huntclub/design/logo';
// App identifiers, shared with infra (universal-link files): one source of truth.
import { APP_ID, APP_LINK_PATHS, APP_NAME, URL_SCHEME, WEB_DOMAINS } from '@huntclub/shared/app';

/**
 * EAS project id: the one place it lives. Project @overcastly/hunt-club-mesh
 * (docs/IOS_BUILD.md). Not a secret.
 */
const EAS_PROJECT_ID = '1eac20db-892d-493e-ac78-fe1fd0200d42';

/**
 * Android 8.0 (API 26): the lowest version that applies font variation axes
 * (weight and width of the Archivo variable font).
 */
const ANDROID_MIN_SDK = 26;

/**
 * Radio link (Bluetooth to the Meshtastic radio). See docs/research/meshtastic.md §3.
 * iOS: keep the link in the background. Android: Bluetooth permissions with
 * BLUETOOTH_SCAN `neverForLocation`; legacy permissions only up to API 30
 * (./plugins/withRadioPermissions). The Android foreground service is declared
 * by app/modules/radio-service itself.
 */
const RADIO_IOS_BACKGROUND_MODES = ['bluetooth-central'];
const RADIO_PLUGINS: NonNullable<ExpoConfig['plugins']> = [
  [
    'react-native-ble-manager',
    {
      neverForLocation: true,
      bluetoothAlwaysPermission: PERMISSION_REASONS.bluetooth,
    },
  ],
  './plugins/withRadioPermissions',
];

/**
 * Join links (`https://<web domain>/join#…`, the Club QR code a phone camera scans or a link sent
 * in Messages) open the app straight away on both platforms once the domain vouches for it: iOS
 * reads the AASA file infra publishes with APPLE_TEAM_ID, Android the assetlinks.json file (once
 * the signing fingerprints are in infra/config). Until then the /join page's "Open in
 * <app>" button hands over with the URL scheme.
 */
const LINK_HOSTS = Object.values(WEB_DOMAINS);
const IOS_ASSOCIATED_DOMAINS = LINK_HOSTS.map((host) => `applinks:${host}`);
const ANDROID_APP_LINKS: NonNullable<NonNullable<ExpoConfig['android']>['intentFilters']> = [
  {
    action: 'VIEW',
    autoVerify: true,
    data: LINK_HOSTS.flatMap((host) =>
      APP_LINK_PATHS.map((pathPrefix) => ({ scheme: 'https', host, pathPrefix })),
    ),
    category: ['BROWSABLE', 'DEFAULT'],
  },
];

/**
 * Crash reports (src/crash/sentry.ts; owner setup in docs/IOS_BUILD.md). The plugin wires the
 * native SDKs and the Xcode and Gradle steps that upload source maps and debug symbols. Those
 * uploads need the SENTRY_AUTH_TOKEN EAS secret (never committed) and are skipped without it, so
 * dev, CI and builds without Sentry still pass. SENTRY_ORG and SENTRY_PROJECT name the project.
 */
export function sentryPlugin(
  env: Partial<Record<string, string>>,
): [string, Record<string, unknown>] {
  return [
    '@sentry/react-native',
    {
      ...(env.SENTRY_ORG ? { organization: env.SENTRY_ORG } : {}),
      ...(env.SENTRY_PROJECT ? { project: env.SENTRY_PROJECT } : {}),
      disableAutoUpload: !env.SENTRY_AUTH_TOKEN,
    },
  ];
}

/** The app icon at each size from its own master (./plugins/withAppIconSizes). */
const APP_ICON_SIZES: [string, unknown] = [
  './plugins/withAppIconSizes',
  {
    ios: {
      dir: IOS_ICON_DIR,
      slots: IOS_ICON_SLOTS.map(([points, scale]) => ({
        points,
        scale,
        file: iosIconFile(iosSlotPx([points, scale])),
      })),
    },
    android: {
      dir: ANDROID_ICON_DIR,
      foregrounds: ANDROID_SMALL_FOREGROUNDS.map(({ density, file }) => ({ density, file })),
    },
  },
];

/** One data type the app collects, for App Store Connect (docs/APP_PRIVACY_LABEL.md, M3). */
const collected = (
  type: string,
  linked: boolean,
  purpose: 'AppFunctionality' | 'Analytics' = 'AppFunctionality',
) => ({
  NSPrivacyCollectedDataType: `NSPrivacyCollectedDataType${type}`,
  NSPrivacyCollectedDataTypeLinked: linked,
  NSPrivacyCollectedDataTypeTracking: false,
  NSPrivacyCollectedDataTypePurposes: [`NSPrivacyCollectedDataTypePurpose${purpose}`],
});

/**
 * iOS privacy manifest (M1, legal baseline 2026-12-12). Required-reason APIs: only reasons the
 * app's own dependencies declare in their PrivacyInfo.xcprivacy (React Native: UserDefaults
 * CA92.1, file timestamp C617.1, system boot time 35F9.1; expo-file-system: disk space E174.1).
 * Collected data: the App Store label answers in docs/APP_PRIVACY_LABEL.md. No tracking.
 */
export const IOS_PRIVACY_MANIFEST: NonNullable<NonNullable<ExpoConfig['ios']>['privacyManifests']> =
  {
    NSPrivacyTracking: false,
    NSPrivacyAccessedAPITypes: [
      ['UserDefaults', 'CA92.1'],
      ['FileTimestamp', 'C617.1'],
      ['SystemBootTime', '35F9.1'],
      ['DiskSpace', 'E174.1'],
    ].map(([category, reason]) => ({
      NSPrivacyAccessedAPIType: `NSPrivacyAccessedAPICategory${category}`,
      NSPrivacyAccessedAPITypeReasons: [reason!],
    })),
    NSPrivacyCollectedDataTypes: [
      collected('EmailAddress', true),
      collected('Name', true),
      collected('UserID', true),
      collected('PreciseLocation', true),
      collected('OtherUserContent', true),
      collected('PurchaseHistory', true),
      collected('CrashData', false),
      // Club usage counts (club_active_day and the lifecycle events, club-data productEvents.ts).
      collected('ProductInteraction', true, 'Analytics'),
    ],
  };

const config: ExpoConfig = {
  name: APP_NAME,
  slug: 'hunt-club-mesh',
  owner: 'overcastly',
  scheme: URL_SCHEME,
  version: '0.1.0',
  // Each screen locks its own orientation (src/app/_layout.tsx): portrait, and landscape for /board.
  orientation: 'default',
  icon: './assets/icon.png',
  // Theme choice System / Dark / Light (src/theme/ThemeProvider): 'automatic' lets
  // iOS and Android report the phone's appearance for System.
  userInterfaceStyle: 'automatic',
  backgroundColor: colors.surface,
  ios: {
    supportsTablet: true,
    bundleIdentifier: APP_ID,
    associatedDomains: IOS_ASSOCIATED_DOMAINS,
    privacyManifests: IOS_PRIVACY_MANIFEST,
    infoPlist: {
      // iOS system prompts: the same words as the in-app explanations (src/permissions/reasons.ts).
      NSLocationWhenInUseUsageDescription: PERMISSION_REASONS.location,
      // The one-time precise location prompt when pinning a check-in spot with Precise Location
      // off (app/modules/phone-settings requestFullAccuracy).
      NSLocationTemporaryUsageDescriptionDictionary: {
        [PRECISE_LOCATION_PURPOSE_KEY]: PERMISSION_FIXES.precise.purpose,
      },
      // Export compliance (App Store Connect): only standard encryption (Meshtastic AES, HTTPS).
      ITSAppUsesNonExemptEncryption: false,
      UIBackgroundModes: RADIO_IOS_BACKGROUND_MODES,
      // Send feedback asks whether the phone has a mail app before opening it (canOpenURL).
      LSApplicationQueriesSchemes: [MAIL_SCHEME],
    },
  },
  android: {
    package: APP_ID,
    // No Google backup: the phone's database holds chat, check-ins and the roster, and the
    // keystore the party and club keys (Expo turns android:allowBackup on unless told). iOS keeps
    // the database off iCloud backup at startup instead (src/db/backup.ts).
    allowBackup: false,
    intentFilters: ANDROID_APP_LINKS,
    adaptiveIcon: {
      backgroundColor: colors.surface,
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    permissions: [
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
      // One short buzz for someone's Ask for a Hand while the app is on screen (no prompt).
      'android.permission.VIBRATE',
    ],
  },
  web: {
    favicon: './assets/favicon.png',
  },
  ...(EAS_PROJECT_ID ? { extra: { eas: { projectId: EAS_PROJECT_ID } } } : {}),
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-font',
    ['expo-build-properties', { android: { minSdkVersion: ANDROID_MIN_SDK } }],
    [
      'expo-splash-screen',
      {
        backgroundColor: SPLASH_COLORS.splashBg,
        image: './assets/splash-icon.png',
        imageWidth: 200,
      },
    ],
    '@maplibre/maplibre-react-native',
    ...RADIO_PLUGINS,
    [
      'expo-camera',
      {
        cameraPermission: PERMISSION_REASONS.camera,
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    'expo-notifications',
    APP_ICON_SIZES,
    // Android 11+ answers canOpenURL only for intents the app declares: Send feedback's mail app.
    ['./plugins/withMailQuery', { scheme: MAIL_SCHEME }],
    sentryPlugin(process.env),
  ],
};

export default config;
