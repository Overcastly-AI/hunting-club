import { sentryPlugin } from '../../app.config';

describe('Sentry config plugin', () => {
  it('skips source-map and symbol upload without the SENTRY_AUTH_TOKEN secret', () => {
    expect(sentryPlugin({})).toEqual(['@sentry/react-native', { disableAutoUpload: true }]);
  });

  it('uploads with the secret, to the named org and project', () => {
    expect(
      sentryPlugin({ SENTRY_AUTH_TOKEN: 'x', SENTRY_ORG: 'org', SENTRY_PROJECT: 'app' }),
    ).toEqual([
      '@sentry/react-native',
      { organization: 'org', project: 'app', disableAutoUpload: false },
    ]);
  });
});
