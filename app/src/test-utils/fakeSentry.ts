/**
 * Stand-in for @sentry/react-native (its native SDK is not in Jest), installed for every test in
 * jest.setup.ts. Tests read the calls from `fakeSentry`.
 */
export const fakeSentry = {
  init: jest.fn(),
  close: jest.fn(() => Promise.resolve(true)),
  captureException: jest.fn(),
  setUser: jest.fn(),
  breadcrumbsIntegration: jest.fn((options: object) => ({ name: 'Breadcrumbs', options })),
};

export const fakeSentryModule = { __esModule: true, ...fakeSentry };
