// The site's visit counts end to end on DynamoDB Local: what the site-forms Lambda stores for a
// page view (counters per UTC day, with their TTL, and nothing about the visitor), the hourly rate
// limit per caller, and the operator's report from them (operators only).
import { GetCommand, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { DAY_MS, SITE_VISITS_REPORT } from '@huntclub/shared';
import {
  PAGE_VIEW_RATE_LIMIT,
  SITE_ANALYTICS_RETENTION_MS,
  utcDay,
} from '@huntclub/shared/siteAnalytics';
import { SHARE_REFS } from '@huntclub/shared/shareLinks';
import { FORM_SOURCES, type FormSource } from '@huntclub/shared/siteForms';
import { ANONYMOUS } from '../index';
import { keys } from '../items';
import { createHmac } from 'node:crypto';
import { RATE_SALT_ATTRIBUTE } from '../rateKey';
import { SITE_ANALYTICS_PREFIXES, TTL_ATTRIBUTE } from '../table';
import { World, expectCode } from '../testing/world';

const IP = '203.0.113.9';

let w: World;
beforeEach(async () => {
  w = await World.create();
  await w.createClub('Oak Ridge', 'alice');
});
afterEach(() => w.destroy());

const today = () => utcDay(w.clock.now());
const dayItems = async (day: string) =>
  (
    await w.raw.send(
      new QueryCommand({
        TableName: w.tableName,
        KeyConditionExpression: 'PK = :pk',
        ExpressionAttributeValues: { ':pk': keys.siteAnalyticsDay(day) },
      }),
    )
  ).Items ?? [];

describe('page view store', () => {
  it('adds to a counter per page and per linking host, storing nothing else', async () => {
    const store = w.pageViews();
    const day = today();
    await store.countPageView({ day, path: '/features', ref: 'www.google.com' });
    await store.countPageView({ day, path: '/features' });
    await store.countPageView({ day, path: '/join' });
    const expiresAt = (Date.parse(`${day}T00:00:00.000Z`) + SITE_ANALYTICS_RETENTION_MS) / 1000;
    const items = await dayItems(day);
    expect(items).toEqual(
      expect.arrayContaining([
        { PK: `PAGEVIEWS#${day}`, SK: 'PATH#/features', views: 2, [TTL_ATTRIBUTE]: expiresAt },
        { PK: `PAGEVIEWS#${day}`, SK: 'PATH#/join', views: 1, [TTL_ATTRIBUTE]: expiresAt },
        { PK: `PAGEVIEWS#${day}`, SK: 'REF#www.google.com', views: 1, [TTL_ATTRIBUTE]: expiresAt },
      ]),
    );
    expect(items).toHaveLength(3);
    // Every attribute of every item: the keys, the count and the TTL. No IP, agent or time.
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(['PK', 'SK', TTL_ATTRIBUTE, 'views'].sort());
    }
  });

  it("adds to a counter per shared link's tag (B3), the tag only, with the day's TTL", async () => {
    const store = w.pageViews();
    const day = today();
    await store.countPageView({ day, path: '/', share: 'share' });
    await store.countPageView({ day, path: '/', ref: 'm.facebook.com', share: 'share' });
    await store.countPageView({ day, path: '/download', share: 'invite' });
    const expiresAt = (Date.parse(`${day}T00:00:00.000Z`) + SITE_ANALYTICS_RETENTION_MS) / 1000;
    const items = await dayItems(day);
    expect(items).toEqual(
      expect.arrayContaining([
        { PK: `PAGEVIEWS#${day}`, SK: 'PATH#/', views: 2, [TTL_ATTRIBUTE]: expiresAt },
        { PK: `PAGEVIEWS#${day}`, SK: 'PATH#/download', views: 1, [TTL_ATTRIBUTE]: expiresAt },
        { PK: `PAGEVIEWS#${day}`, SK: 'REF#m.facebook.com', views: 1, [TTL_ATTRIBUTE]: expiresAt },
        { PK: `PAGEVIEWS#${day}`, SK: 'SHARE#share', views: 2, [TTL_ATTRIBUTE]: expiresAt },
        { PK: `PAGEVIEWS#${day}`, SK: 'SHARE#invite', views: 1, [TTL_ATTRIBUTE]: expiresAt },
      ]),
    );
    expect(items).toHaveLength(5);
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(['PK', 'SK', TTL_ATTRIBUTE, 'views'].sort());
    }
  });
});

describe('page view store', () => {
  it('expires a day 400 days after it starts (DynamoDB TTL)', async () => {
    const store = w.pageViews();
    await store.countPageView({ day: '2026-12-11', path: '/' });
    const [item] = await dayItems('2026-12-11');
    expect(new Date(Number(item![TTL_ATTRIBUTE]) * 1000).toISOString()).toBe(
      '2028-01-15T00:00:00.000Z',
    );
  });

  it("limits a caller per hourly window, keyed by its IP's HMAC under the day salt, expiring with the window", async () => {
    const store = w.pageViews();
    for (let i = 0; i < PAGE_VIEW_RATE_LIMIT.max; i++) {
      expect(await store.takeRateSlot(IP)).toBe('ok');
    }
    expect(await store.takeRateSlot(IP)).toBe('limited');
    expect(await store.takeRateSlot('198.51.100.7')).toBe('ok');

    const at = w.clock.now().getTime();
    const start = at - (at % PAGE_VIEW_RATE_LIMIT.windowMs);
    const { Item: saltItem } = await w.raw.send(
      new GetCommand({ TableName: w.tableName, Key: keys.rateSalt(utcDay(w.clock.now())) }),
    );
    const salt = Buffer.from(String(saltItem![RATE_SALT_ATTRIBUTE]), 'base64');
    const callerKey = createHmac('sha256', salt).update(IP).digest('hex');
    const { Item } = await w.raw.send(
      new GetCommand({
        TableName: w.tableName,
        Key: keys.pageViewRate(callerKey, new Date(start).toISOString()),
      }),
    );
    expect(Item).toEqual({
      PK: `${SITE_ANALYTICS_PREFIXES.rate}${callerKey}`,
      SK: `WINDOW#${new Date(start).toISOString()}`,
      views: PAGE_VIEW_RATE_LIMIT.max,
      [TTL_ATTRIBUTE]: (start + PAGE_VIEW_RATE_LIMIT.windowMs) / 1000,
    });
    expect(JSON.stringify(Item)).not.toContain(IP);

    // The next window starts over.
    w.clock.advance(PAGE_VIEW_RATE_LIMIT.windowMs);
    expect(await store.takeRateSlot(IP)).toBe('ok');
  });
});

/** Views today (day0) and yesterday (day1), and one the day before, outside a 2-day span. */
async function countTwoDaysOfViews(): Promise<{ day0: string; day1: string }> {
  const store = w.pageViews();
  const day0 = today();
  const day1 = utcDay(new Date(w.clock.now().getTime() - DAY_MS));
  await store.countPageView({ day: day0, path: '/', ref: 'www.google.com' });
  await store.countPageView({ day: day0, path: '/pricing', ref: 'www.google.com' });
  await store.countPageView({ day: day0, path: '/pricing', ref: 'forum.example.org' });
  await store.countPageView({ day: day1, path: '/join' });
  await store.countPageView({ day: day1, path: '/', share: 'share' });
  await store.countPageView({ day: day0, path: '/download', share: 'party' });
  await store.countPageView({ day: day0, path: '/', share: 'share' });
  await store.countPageView({ day: day1, path: '/clubs', ref: 'forum.example.org' });
  await store.countPageView({ day: day1, path: '/clubs', ref: 'forum.example.org' });
  // Outside a 2-day span: not reported.
  await store.countPageView({
    day: utcDay(new Date(w.clock.now().getTime() - 2 * DAY_MS)),
    path: '/',
    ref: 'old.example.com',
  });

  return { day0, day1 };
}

describe('getSiteVisits', () => {
  it('reports every day of the span, views per page most first, and the top referrers', async () => {
    const owner = w.makeOperator('owner');
    const { day0, day1 } = await countTwoDaysOfViews();
    const report = await w.data.getSiteVisits(owner, '2');
    expect(report).toEqual({
      from: day1,
      to: day0,
      days: [
        {
          day: day1,
          paths: [
            { path: '/clubs', views: 2 },
            { path: '/', views: 1 },
            { path: '/join', views: 1 },
          ],
        },
        {
          day: day0,
          paths: [
            { path: '/', views: 2 },
            { path: '/pricing', views: 2 },
            { path: '/download', views: 1 },
          ],
        },
      ],
      referrers: [
        { host: 'forum.example.org', views: 3 },
        { host: 'www.google.com', views: 2 },
      ],
      // Every tag, in allow-list order, zero included.
      shareLinks: [
        { share: 'share', views: 2 },
        { share: 'party', views: 1 },
        { share: 'invite', views: 0 },
      ],
      formSources: FORM_SOURCES.map((source) => ({ source, sends: 0 })),
    });
  });

  it('defaults to SITE_VISITS_REPORT.defaultDays, empty days included', async () => {
    const report = await w.data.getSiteVisits(w.makeOperator('owner'));
    expect(report.days).toHaveLength(SITE_VISITS_REPORT.defaultDays);
    expect(report.to).toBe(today());
    expect(report.days.every((d) => d.paths.length === 0)).toBe(true);
    expect(report.referrers).toEqual([]);
    expect(report.shareLinks).toEqual(SHARE_REFS.map((share) => ({ share, views: 0 })));
  });
});

describe('beta list forms by page (launch order S9)', () => {
  it("adds to a counter per page a form was sent from, the page only, with the day's TTL", async () => {
    const store = w.pageViews();
    const day = today();
    await store.countFormSend({ day, source: 'pricing' });
    await store.countFormSend({ day, source: 'pricing' });
    await store.countFormSend({ day, source: 'features' });
    const expiresAt = (Date.parse(`${day}T00:00:00.000Z`) + SITE_ANALYTICS_RETENTION_MS) / 1000;
    const items = await dayItems(day);
    expect(items).toEqual(
      expect.arrayContaining([
        { PK: `PAGEVIEWS#${day}`, SK: 'FORM#pricing', views: 2, [TTL_ATTRIBUTE]: expiresAt },
        { PK: `PAGEVIEWS#${day}`, SK: 'FORM#features', views: 1, [TTL_ATTRIBUTE]: expiresAt },
      ]),
    );
    expect(items).toHaveLength(2);
  });

  it('reports the forms sent from each page over the span, every page, zero included', async () => {
    const store = w.pageViews();
    const day0 = today();
    const day1 = utcDay(new Date(w.clock.now().getTime() - DAY_MS));
    await store.countFormSend({ day: day0, source: 'clubs' });
    await store.countFormSend({ day: day1, source: 'clubs' });
    await store.countFormSend({ day: day1, source: 'home' });
    // Outside a 2-day span: not reported. Page views of the same days stay page views.
    await store.countFormSend({
      day: utcDay(new Date(w.clock.now().getTime() - 2 * DAY_MS)),
      source: 'home',
    });
    await store.countPageView({ day: day0, path: '/clubs' });
    const report = await w.data.getSiteVisits(w.makeOperator('owner'), '2');
    const sent: Partial<Record<FormSource, number>> = { clubs: 2, home: 1 };
    expect(report.formSources).toEqual(
      FORM_SOURCES.map((source) => ({ source, sends: sent[source] ?? 0 })),
    );
    expect(report.days.flatMap((d) => d.paths)).toEqual([{ path: '/clubs', views: 1 }]);
  });
});

describe('getSiteVisits', () => {
  it('keeps only the top referrers', async () => {
    const store = w.pageViews();
    for (let n = 0; n < SITE_VISITS_REPORT.topReferrers + 3; n++) {
      await store.countPageView({ day: today(), path: '/', ref: `site${n}.example.com` });
    }
    const report = await w.data.getSiteVisits(w.makeOperator('owner'), '1');
    expect(report.referrers).toHaveLength(SITE_VISITS_REPORT.topReferrers);
  });

  it('refuses a span that is not 1 to 90 days', async () => {
    const owner = w.makeOperator('owner');
    for (const days of ['0', '91', 'abc', '1.5', '']) {
      await expectCode(w.data.getSiteVisits(owner, days), 'invalid');
    }
  });

  it('is for operators only: a club admin is forbidden, anonymous callers are refused', async () => {
    await expectCode(w.data.getSiteVisits(w.as('alice')), 'forbidden');
    await expectCode(w.data.getSiteVisits(ANONYMOUS), 'not_authenticated');
  });
});
