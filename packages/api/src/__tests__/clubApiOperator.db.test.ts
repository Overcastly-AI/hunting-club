// Club API end to end on DynamoDB Local: the operator routes.
import { SERVICE } from '@huntclub/club-data';
import {
  API_PATHS,
  OPERATOR_PAGING,
  SITE_VISITS_REPORT,
  SiteVisitsReportSchema,
  MetricsReportSchema,
  formatMetricsReport,
} from '@huntclub/shared';
import { urlEvent } from '../testing/requests';
import { api, call, pool, useClubApiWorld, w } from '../testing/clubApiWorld';

useClubApiWorld();

/** A request with its answer's headers too. */
async function operatorCall(as: string, path: string, query?: Record<string, string>) {
  const res = await api(
    urlEvent('GET', path, {
      ...(query ? { query } : {}),
      headers: { authorization: `Bearer ${pool.accessToken(w.user(as))}` },
    }),
  );
  return { status: res.statusCode, body: JSON.parse(res.body), headers: res.headers };
}

beforeAll(async () => {
  w.makeOperator('owner');
  await w.siteForms().addContactMessage({
    name: 'Sam Hill',
    email: 'sam@example.com',
    message: 'When does the beta open?',
  });
});

describe('operator routes (read-only, operators only)', () => {
  it('GET /operator/me says who is an operator, never cached', async () => {
    const owner = await operatorCall('owner', '/operator/me');
    expect(owner.status).toBe(200);
    expect(owner.body).toEqual({ operator: true });
    expect(owner.headers['cache-control']).toBe('no-store');
    // A club admin is not an operator.
    expect((await operatorCall('max', '/operator/me')).body).toEqual({ operator: false });
  });

  it('GET /operator/contact-messages lists them for operators, 403 for anyone else', async () => {
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const owner = await operatorCall('owner', '/operator/contact-messages');
    expect(owner.status).toBe(200);
    expect(owner.headers['cache-control']).toBe('no-store');
    expect(owner.body.messages).toEqual([
      expect.objectContaining({ name: 'Sam Hill', message: 'When does the beta open?' }),
    ]);
    const admin = await operatorCall('max', '/operator/contact-messages');
    expect(admin.status).toBe(403);
    expect(admin.body.error.code).toBe('forbidden');
    // Logs carry the route and status only: never a name, an address or a message.
    const logged = log.mock.calls.flat().join('\n');
    expect(logged).toContain('/operator/contact-messages');
    expect(logged).not.toMatch(/Sam Hill|sam@example|beta open/);
  });

  it('refuses a cursor it never gave with 400', async () => {
    const res = await operatorCall('owner', '/operator/contact-messages', {
      [OPERATOR_PAGING.cursorParam]: 'e30',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid');
  });
});

describe('operator routes (read-only, operators only)', () => {
  it('GET /operator/site-visits reports the visit counts to operators, 403 for anyone else', async () => {
    const day = new Date().toISOString().slice(0, 10);
    await w.pageViews().countPageView({ day, path: '/pricing', ref: 'forum.example.org' });
    const owner = await operatorCall('owner', API_PATHS.operatorSiteVisits, {
      [SITE_VISITS_REPORT.daysParam]: '7',
    });
    expect(owner.status).toBe(200);
    expect(owner.headers['cache-control']).toBe('no-store');
    expect(SiteVisitsReportSchema.parse(owner.body).days).toHaveLength(7);
    expect(owner.body.days.at(-1)).toEqual({ day, paths: [{ path: '/pricing', views: 1 }] });
    expect(owner.body.referrers).toEqual([{ host: 'forum.example.org', views: 1 }]);
    expect(owner.body.shareLinks).toEqual([
      { share: 'share', views: 0 },
      { share: 'party', views: 0 },
      { share: 'invite', views: 0 },
    ]);
    // The default span.
    const all = await operatorCall('owner', API_PATHS.operatorSiteVisits);
    expect(all.body.days).toHaveLength(SITE_VISITS_REPORT.defaultDays);

    const admin = await operatorCall('max', API_PATHS.operatorSiteVisits);
    expect(admin.status).toBe(403);
    expect(admin.body.error.code).toBe('forbidden');
    // Not even a bad span tells a non-operator anything but 403.
    const badSpan = await operatorCall('max', API_PATHS.operatorSiteVisits, {
      [SITE_VISITS_REPORT.daysParam]: '999',
    });
    expect(badSpan.status).toBe(403);
  });
});

describe('operator routes (read-only, operators only)', () => {
  it('GET /operator/metrics answers the latest snapshots and their block to operators only', async () => {
    const none = await operatorCall('owner', API_PATHS.operatorMetrics);
    expect(none.status).toBe(200);
    expect(none.headers['cache-control']).toBe('no-store');
    expect(MetricsReportSchema.parse(none.body)).toEqual({
      day: null,
      week: null,
      text: 'METRICS: no snapshot yet',
    });
    const { day, week } = await w.data.writeMetricsSnapshots(SERVICE, new Set());
    const owner = await operatorCall('owner', API_PATHS.operatorMetrics);
    expect(MetricsReportSchema.parse(owner.body)).toEqual({
      day,
      week,
      text: formatMetricsReport({ day, week }),
    });
    const admin = await operatorCall('max', API_PATHS.operatorMetrics);
    expect(admin.status).toBe(403);
    expect(admin.body.error.code).toBe('forbidden');
    expect((await call('GET', API_PATHS.operatorMetrics)).status).toBe(401);
  });

  it('refuses a site-visits span outside 1 to 90 days with 400', async () => {
    const res = await operatorCall('owner', API_PATHS.operatorSiteVisits, {
      [SITE_VISITS_REPORT.daysParam]: String(SITE_VISITS_REPORT.maxDays + 1),
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid');
  });

  it('needs a token (401)', async () => {
    expect((await call('GET', '/operator/me')).status).toBe(401);
    expect((await call('GET', '/operator/contact-messages')).status).toBe(401);
    expect((await call('GET', API_PATHS.operatorSiteVisits)).status).toBe(401);
  });
});
