import { ADMIN_PAGES, ADMIN_PATH, adminPageHash, adminUrl, WEB_DOMAINS } from '../app';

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
