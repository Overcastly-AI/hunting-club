import {
  ADMIN_PAGES,
  ADMIN_PATH,
  adminPageHash,
  adminUrl,
  BUILD_ENVIRONMENT,
  BUILD_WEB_ORIGIN,
  httpsOrigin,
  WEB_DOMAINS,
} from '../app';
import { BUILD_CLOUD, CLOUD_ENVIRONMENTS } from '../cloud';

describe('web origins', () => {
  it('builds an https origin from a host name, with no trailing slash', () => {
    expect(httpsOrigin('tiles.example.com')).toBe('https://tiles.example.com');
  });

  it('points every build at dev, its web domain and its cloud, until production exists', () => {
    expect(BUILD_ENVIRONMENT).toBe('dev');
    expect(BUILD_WEB_ORIGIN).toBe('https://huntclub-dev.jaycobjones.com');
    expect(BUILD_CLOUD).toBe(CLOUD_ENVIRONMENTS.dev);
  });
});

describe('club admin links', () => {
  it('opens the admin home, or one of its pages by hash, on the environment web domain', () => {
    expect(adminUrl('dev')).toBe(`https://${WEB_DOMAINS.dev}${ADMIN_PATH}`);
    expect(adminUrl('dev', 'roster')).toBe(`https://${WEB_DOMAINS.dev}/app/#/roster`);
  });

  it('names every admin page and links each by its hash path', () => {
    expect(Object.keys(ADMIN_PAGES)).toEqual([
      'club',
      'settings',
      'roster',
      'stands',
      'harvests',
      'maps',
      'billing',
      'operator',
    ]);
    expect(adminPageHash('billing')).toBe('#/billing');
  });
});
