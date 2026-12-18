// The site's visit counts (launch order B2): when the page-view script sends nothing (Do Not
// Track, Global Privacy Control, a page not counted), what it sends, and the allow-list of fields
// stored for a view.
import { JOIN_PATH, SITE_PAGE_PATHS, WEB_DOMAINS } from '../../app';
import {
  BARE_COUNT_PATHS,
  COUNTED_PATHS,
  countedPath,
  headersRefuseTracking,
  pageViewFor,
  formSendRecord,
  pageViewRecord,
  referrerHost,
  refusesTracking,
  utcDay,
  utcDaySpan,
} from '../siteAnalytics';
import { SHARE_REFS } from '../../shareLinks';
import { PageViewSchema } from '../siteAnalyticsSchema';

const HOST = WEB_DOMAINS.dev;
const PAGE = { pathname: '/features', search: '', host: HOST, referrer: '' };
const NO_SIGNALS = {};

describe('tracking signals', () => {
  it.each([
    [{ doNotTrack: '1' }, true],
    [{ doNotTrack: 'yes' }, true],
    [{ globalPrivacyControl: true }, true],
    [{ doNotTrack: '1', globalPrivacyControl: true }, true],
    [{ doNotTrack: '0' }, false],
    [{ doNotTrack: 'unspecified' }, false],
    [{ doNotTrack: null, globalPrivacyControl: false }, false],
    [{}, false],
  ])('refusesTracking(%j) is %s', (signals, refused) => {
    expect(refusesTracking(signals)).toBe(refused);
  });

  it.each([
    [{ dnt: '1' }, true],
    [{ DNT: '1' }, true],
    [{ 'sec-gpc': '1' }, true],
    [{ 'Sec-GPC': ' 1 ' }, true],
    [{ dnt: '0' }, false],
    [{ 'sec-gpc': '0' }, false],
    [{ 'user-agent': 'x' }, false],
    [{}, false],
  ])('headersRefuseTracking(%j) is %s', (headers, refused) => {
    expect(headersRefuseTracking(headers)).toBe(refused);
  });

  it('sends nothing at all when the browser has Do Not Track or Global Privacy Control on', () => {
    const page = { ...PAGE, referrer: 'https://www.google.com/' };
    expect(pageViewFor(page, { doNotTrack: '1' })).toBeUndefined();
    expect(pageViewFor(page, { globalPrivacyControl: true })).toBeUndefined();
    expect(pageViewFor(page, NO_SIGNALS)).toEqual({ path: '/features', ref: 'www.google.com' });
  });
});

describe('what the page-view script sends', () => {
  it('counts the site pages and /join, and nothing else', () => {
    expect(COUNTED_PATHS).toEqual([...Object.values(SITE_PAGE_PATHS), JOIN_PATH]);
    expect(countedPath('/')).toBe('/');
    expect(countedPath('/features/')).toBe('/features');
    expect(countedPath('/app/')).toBeUndefined();
    expect(countedPath('/nope')).toBeUndefined();
    expect(pageViewFor({ ...PAGE, pathname: '/app/' }, NO_SIGNALS)).toBeUndefined();
  });

  it("sends nothing from anywhere but the site's own domains (a preview, a test run, a copy)", () => {
    expect(pageViewFor({ ...PAGE, host: 'localhost:4173' }, NO_SIGNALS)).toBeUndefined();
    expect(pageViewFor({ ...PAGE, host: 'copy.example.com' }, NO_SIGNALS)).toBeUndefined();
    expect(pageViewFor(PAGE, NO_SIGNALS)).toEqual({ path: '/features' });
  });

  it('sends only the host of another site that linked here', () => {
    expect(referrerHost('https://www.Google.com/search?q=hunting+app', HOST)).toBe(
      'www.google.com',
    );
    expect(referrerHost(`https://${HOST}/pricing`, HOST)).toBeUndefined();
    expect(referrerHost('android-app://com.google.android.gm/', 'x.com')).toBeUndefined();
    expect(referrerHost('not a url', 'x.com')).toBeUndefined();
    expect(referrerHost('', 'x.com')).toBeUndefined();
    expect(pageViewFor({ ...PAGE, referrer: `https://${HOST}/` }, NO_SIGNALS)).toEqual({
      path: '/features',
    });
  });

  it('sends /join as a bare count: never its referrer', () => {
    expect(BARE_COUNT_PATHS).toEqual([JOIN_PATH]);
    expect(
      pageViewFor({ ...PAGE, pathname: JOIN_PATH, referrer: 'https://mail.example.com/' }, {}),
    ).toEqual({ path: JOIN_PATH });
  });
});

describe('what the page-view script sends', () => {
  it("sends a shared link's tag only when it is allow-listed (B3), and never on /join", () => {
    for (const share of SHARE_REFS) {
      expect(pageViewFor({ ...PAGE, pathname: '/', search: `?ref=${share}` }, NO_SIGNALS)).toEqual({
        path: '/',
        share,
      });
    }
    // With the referrer and other query parameters: only the tag, never the rest of the query.
    expect(
      pageViewFor(
        {
          ...PAGE,
          search: '?utm_source=x&ref=share&email=a%40b.c',
          referrer: 'https://m.facebook.com/',
        },
        NO_SIGNALS,
      ),
    ).toEqual({ path: '/features', ref: 'm.facebook.com', share: 'share' });
    for (const search of [
      '?ref=Share',
      '?ref=newsletter',
      '?ref=',
      '?ref=a%40b.c',
      '?share=share',
      '',
    ]) {
      expect(pageViewFor({ ...PAGE, search }, NO_SIGNALS)).toEqual({ path: '/features' });
    }
    expect(pageViewFor({ ...PAGE, pathname: JOIN_PATH, search: '?ref=invite' }, {})).toEqual({
      path: JOIN_PATH,
    });
    expect(pageViewFor({ ...PAGE, search: '?ref=share' }, { doNotTrack: '1' })).toBeUndefined();
  });
});

describe('what the page-view script sends', () => {
  it('checks a view: a counted path and an optional host only', () => {
    expect(PageViewSchema.safeParse({ path: '/', ref: 'example.com' }).success).toBe(true);
    expect(PageViewSchema.safeParse({ path: '/', share: 'invite' }).success).toBe(true);
    for (const bad of [
      { path: '/admin' },
      { path: '/', ref: 'Example.com' },
      { path: '/', ref: 'https://example.com' },
      { path: '/', ref: `${'a'.repeat(250)}.com` },
      { ref: 'example.com' },
      { path: '/', share: 'newsletter' },
      { path: '/', share: 'SHARE' },
    ]) {
      expect(PageViewSchema.safeParse(bad).success).toBe(false);
    }
  });
});

describe('what is stored for a view (the allow-list)', () => {
  const AT = new Date('2026-12-11T23:59:59.000Z');

  it('keeps the UTC day, the path and the referrer host, and drops everything else', () => {
    const sent = PageViewSchema.parse({
      path: '/pricing',
      ref: 'www.facebook.com',
      ip: '203.0.113.9',
      userAgent: 'Mozilla/5.0',
      query: 'utm_source=x',
      screen: '390x844',
    });
    const record = pageViewRecord(sent, AT);
    expect(record).toEqual({ day: '2026-12-11', path: '/pricing', ref: 'www.facebook.com' });
    expect(Object.keys(record).sort()).toEqual(['day', 'path', 'ref']);
  });

  it('counts a form sent by its UTC day and page only (launch order S9)', () => {
    const record = formSendRecord('pricing', new Date('2026-12-11T23:59:59.999Z'));
    expect(record).toEqual({ day: '2026-12-11', source: 'pricing' });
  });

  it('spans whole UTC days ending today, oldest first, across a month end', () => {
    expect(utcDaySpan(new Date('2026-12-02T23:00:00.000Z'), 3)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
    ]);
  });

  it('keeps no time of day: the bucket is the UTC calendar day', () => {
    expect(utcDay(AT)).toBe('2026-12-11');
    expect(utcDay(new Date('2026-12-12T00:00:00.000Z'))).toBe('2026-12-12');
  });

  it('keeps no referrer or tag for /join, whatever was sent', () => {
    expect(pageViewRecord({ path: JOIN_PATH, ref: 'example.com', share: 'invite' }, AT)).toEqual({
      day: '2026-12-11',
      path: JOIN_PATH,
    });
  });

  it("keeps a shared link's allow-listed tag with the page (B3)", () => {
    const sent = PageViewSchema.parse({ path: '/', share: 'party', campaign: 'x' });
    expect(pageViewRecord(sent, AT)).toEqual({ day: '2026-12-11', path: '/', share: 'party' });
  });
});
