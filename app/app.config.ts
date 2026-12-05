import type { ExpoConfig } from 'expo/config';

// Expo's config loader needs the explicit .ts extension.
import { radioCopy } from './src/radio/copy.ts';
// Constants-only subpath of the shared design tokens (Expo's config loader reads it).
import { colors } from '@huntclub/design/colors';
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
 * Plain-language reason for location, shown by iOS in the system prompt. The
 * in-app explanation before it is in src/permissions/location.ts.
 */
const LOCATION_USAGE =
  'Hunt Club Mesh uses your location to put you on the map and center the map on you. It stays on this phone. Your party or club only sees where you are while you are checked in.';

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
      bluetoothAlwaysPermission: radioCopy.permissions.iosBluetoothUsage,
    },
  ],
  './plugins/withRadioPermissions',
];

/**
 * iOS camera prompt. The camera only scans Party and Club QR codes; the
 * in-app explanation before it is in src/permissions/camera.ts.
 */
const CAMERA_USAGE =
  'Hunt Club Mesh uses the camera only to scan party and club QR codes. No photos are taken or saved.';

/**
 * Join links (`https://<web domain>/join#…`, the Club QR code a phone camera scans or a link sent
 * in Messages) open the app straight away on both platforms once the domain vouches for it: iOS
 * reads the AASA file infra publishes with APPLE_TEAM_ID, Android the assetlinks.json file (once
 * the signing fingerprints are in infra/config). Until then the /join page's "Open in Hunt Club
 * Mesh" button hands over with the URL scheme.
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
    infoPlist: {
      NSLocationWhenInUseUsageDescription: LOCATION_USAGE,
      // Export compliance (App Store Connect): only standard encryption (Meshtastic AES, HTTPS).
      ITSAppUsesNonExemptEncryption: false,
      UIBackgroundModes: RADIO_IOS_BACKGROUND_MODES,
    },
  },
  android: {
    package: APP_ID,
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
        backgroundColor: colors.surface,
        image: './assets/splash-icon.png',
        imageWidth: 200,
      },
    ],
    '@maplibre/maplibre-react-native',
    ...RADIO_PLUGINS,
    [
      'expo-camera',
      { cameraPermission: CAMERA_USAGE, microphonePermission: false, recordAudioAndroid: false },
    ],
    'expo-notifications',
    sentryPlugin(process.env),
  ],
};

export default config;
