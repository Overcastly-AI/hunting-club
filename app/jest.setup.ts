import { Modal } from 'react-native';

// Screens and sheets read safe-area insets; Jest has no native safe area.
jest.mock(
  'react-native-safe-area-context',
  () => jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

// Load React Native's Modal (behind Sheet) here, outside any test's 5 s timeout.
// Its first load pulls in a large module graph: on a cold CI transform cache that
// took over 3 s inside the first test that rendered a sheet (PartyStep, 2026-11-26).
void Modal;

// jest-expo stubs expo-crypto's native module, so its randomUUID returns undefined; new local
// records (a stand an admin adds offline) need real ids, which Node's own crypto gives.
jest.mock('expo-crypto', () => ({
  ...jest.requireActual('expo-crypto'),
  randomUUID: () => jest.requireActual<typeof import('node:crypto')>('node:crypto').randomUUID(),
}));

// Sentry's native SDK is not in Jest; crash reporting is off there anyway (no DSN).
jest.mock(
  '@sentry/react-native',
  () =>
    jest.requireActual<typeof import('./src/test-utils/fakeSentry')>('./src/test-utils/fakeSentry')
      .fakeSentryModule,
);

// The Layers sheet asks the real tile host whether our hosted archives are up and whether it
// answers at all; no test reaches it (src/map/__tests__/missingArchives.test.tsx stands in a
// host of its own). The field's case by default: no signal, so a layer not saved says Needs
// signal; a test with signal sets its own answer (src/map/__tests__/layerBadges.test.tsx).
jest.mock('@huntclub/shared/useTileHost', () => ({
  useTileHost: jest.fn(() => ({ missing: [], signal: false })),
}));

// Entitlement tokens in tests are signed with a test key (fakeClubApi signs as the club API does):
// the app trusts that key here instead of the cloud environment's.
jest.mock('./src/club/entitlementTrust', () => ({
  TRUSTED_ENTITLEMENT_KEYS: [
    jest.requireActual<typeof import('./src/test-utils/entitlementKeys')>(
      './src/test-utils/entitlementKeys',
    ).TEST_ENTITLEMENT.publicKey,
  ],
}));
