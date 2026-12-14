// The Lambda entry points: configuration checks and the auth gate. The handlers'
// behaviour is tested in packages/api against DynamoDB Local.
import {
  API_ENV,
  CLUB_API_SECRETS,
  COMP_PLANS_SECRETS,
  STRIPE_WEBHOOK_SECRETS,
  secretParameterName,
  secretParameterEnvVar,
} from '../config';
import { type FunctionUrlResult, NOT_CONFIGURED_MESSAGE } from '@huntclub/api';
import { API_PATHS, apiPath } from '@huntclub/shared';
import { SITE_FORM_PATHS } from '@huntclub/shared/siteForms';
import { fetchedUrl } from '@huntclub/shared/testing';
import { handler as clubApi } from '../lambda/club-api';
import { handler as compPlans } from '../lambda/comp-plans';
import { handler as mapPackBuilder, userAgent } from '../lambda/map-pack-builder';
import { handler as metrics } from '../lambda/metrics';
import { handler as siteForms } from '../lambda/site-forms';
import { handler as stripeWebhook } from '../lambda/stripe-webhook';
import { handler as tileJsonMirror } from '../lambda/tilejson-mirror';

const CLUB = '00000000-0000-4000-8000-000000000001';
const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
  jest.restoreAllMocks();
});
/** The server's log lines (console.log, silenced). */
let logged: jest.SpyInstance;
beforeEach(() => {
  logged = jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

/** A public 503 that names nothing; the unset variables are named in the server's log only. */
function expectNotConfigured(res: FunctionUrlResult, missing: readonly string[]) {
  expect(res.statusCode).toBe(503);
  expect(JSON.parse(res.body).error).toEqual({
    code: 'not_configured',
    message: NOT_CONFIGURED_MESSAGE,
  });
  for (const name of missing) expect(res.body).not.toContain(name);
  const lines = logged.mock.calls.map(([line]: unknown[]) => JSON.parse(String(line)) as unknown);
  expect(lines).toContainEqual(expect.objectContaining({ msg: 'not configured', missing }));
}

function wireEnv() {
  process.env[API_ENV.envName] = 'dev';
  process.env[API_ENV.tableName] = 'table';
  process.env[API_ENV.userPoolId] = 'us-east-1_pool';
  process.env[API_ENV.userPoolClientIds] = 'app,web';
  process.env[API_ENV.webOrigin] = 'https://web.test';
  process.env[API_ENV.stripePrices] = '{}';
  process.env[API_ENV.mapPackBuilder] = 'builder';
  process.env[API_ENV.mapPackBucket] = 'bucket';
  process.env[API_ENV.compPlans] = 'comp-plans';
  for (const key of [...CLUB_API_SECRETS, ...STRIPE_WEBHOOK_SECRETS, ...COMP_PLANS_SECRETS]) {
    process.env[secretParameterEnvVar(key)] = secretParameterName('dev', key);
  }
}

const request = (path: string, headers: Record<string, string> = {}) => ({
  rawPath: path,
  headers,
  requestContext: { http: { method: 'GET' } },
});

describe('club-api entry', () => {
  it('rejects requests without a valid bearer token before touching the table', async () => {
    wireEnv();
    expect((await clubApi(request('/me/clubs'))).statusCode).toBe(401);
    expect((await clubApi(request('/me/clubs', { authorization: 'Basic abc' }))).statusCode).toBe(
      401,
    );
    expect(
      (await clubApi(request('/me/clubs', { authorization: 'Bearer not.a.jwt' }))).statusCode,
    ).toBe(401);
  });

  it('asks the Census for no one without a valid token (the geocode route)', async () => {
    wireEnv();
    const census = jest.spyOn(globalThis, 'fetch');
    const geocode = request(apiPath(API_PATHS.geocode, { clubId: CLUB }), {
      authorization: 'Bearer not.a.jwt',
    });
    const res = await clubApi({ ...geocode, rawQueryString: 'q=2101+6th+St+Tuscaloosa' });
    expect(res.statusCode).toBe(401);
    expect(census).not.toHaveBeenCalled();
  });

  it('answers 503 when misconfigured, naming what is missing in its log only', async () => {
    wireEnv();
    delete process.env[API_ENV.userPoolId];
    expectNotConfigured(await clubApi(request('/me/clubs')), [API_ENV.userPoolId]);
  });
});

describe('site-forms entry', () => {
  const post = (body: string) => ({
    rawPath: SITE_FORM_PATHS.waitlist,
    body,
    requestContext: { http: { method: 'POST', sourceIp: '203.0.113.9' } },
  });

  it('answers 400 to an empty body before touching the table (the smoke check)', async () => {
    wireEnv();
    const res = await siteForms(post(''));
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error.code).toBe('invalid');
  });

  it('answers 503 when misconfigured, naming what is missing in its log only', async () => {
    wireEnv();
    delete process.env[API_ENV.tableName];
    expectNotConfigured(await siteForms(post('{}')), [API_ENV.tableName]);
  });
});

describe('stripe-webhook entry', () => {
  it('refuses an unsigned request with 400 before reading any secret', async () => {
    wireEnv();
    // Even with no configuration at all, an unsigned request gets a plain 400.
    delete process.env[API_ENV.tableName];
    const res = await stripeWebhook(request('/'));
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).error.code).toBe('invalid');
  });

  it('answers 503 when misconfigured, naming what is missing in its log only', async () => {
    wireEnv();
    delete process.env[API_ENV.tableName];
    delete process.env[secretParameterEnvVar('stripeWebhookSecret')];
    expectNotConfigured(await stripeWebhook(request('/', { 'stripe-signature': 't=1,v1=x' })), [
      API_ENV.tableName,
      secretParameterEnvVar('stripeWebhookSecret'),
    ]);
  });
});

describe('comp-plans entry', () => {
  it('fails loudly and names what is missing when misconfigured', async () => {
    wireEnv();
    delete process.env[API_ENV.tableName];
    await expect(compPlans({ source: 'aws.events' })).rejects.toThrow(
      `missing ${API_ENV.tableName}`,
    );
  });

  it('rejects an event that is neither a grant nor the schedule', async () => {
    wireEnv();
    await expect(compPlans({ hello: 'world' })).rejects.toThrow();
  });
});

describe('metrics entry', () => {
  it('fails loudly and names what is missing when misconfigured', async () => {
    wireEnv();
    delete process.env[API_ENV.tableName];
    await expect(metrics({ source: 'aws.events' })).rejects.toThrow(`missing ${API_ENV.tableName}`);
  });

  it('rejects an event that is not its schedule', async () => {
    wireEnv();
    await expect(metrics({ hello: 'world' })).rejects.toThrow('metrics: not the schedule');
  });
});

describe('map-pack-builder entry', () => {
  it('fails loudly and names what is missing when misconfigured', async () => {
    wireEnv();
    delete process.env[API_ENV.mapPackBucket];
    await expect(mapPackBuilder({})).rejects.toThrow(`missing ${API_ENV.mapPackBucket}`);
  });

  it('rejects a malformed build before fetching anything', async () => {
    wireEnv();
    const fetchSpy = jest.spyOn(globalThis, 'fetch');
    await expect(mapPackBuilder({ clubId: 'x' })).rejects.toThrow();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('identifies itself to USGS by product and site only', () => {
    expect(userAgent('https://web.test')).toBe('HuntClubMesh-MapPacks/1.0 (+https://web.test)');
  });
});

describe('tilejson-mirror entry', () => {
  const context = { getRemainingTimeInMillis: () => 30_000 };
  const deploy = {
    RequestType: 'Create',
    ResponseURL: 'https://answers.test/signed',
    StackId: 'stack',
    RequestId: 'request',
    LogicalResourceId: 'TileJsonOnDeploy',
  };
  /** Answers CloudFormation's signed URL; anything else (OpenFreeMap) is unexpected here. */
  const answers = () =>
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (url !== deploy.ResponseURL) throw new Error(`unexpected fetch ${fetchedUrl(url)}`);
      return new Response(null, { status: 200 });
    });
  const answered = (spy: ReturnType<typeof answers>) => {
    const body = spy.mock.calls[0]![1]!.body;
    if (typeof body !== 'string') throw new Error('the handler sent no JSON body');
    return JSON.parse(body) as { Status: string; Reason?: string };
  };

  it('fails a scheduled run loudly and names what is missing when misconfigured', async () => {
    await expect(tileJsonMirror({}, context)).rejects.toThrow(`missing ${API_ENV.tileBucket}`);
  });

  it('fails the deploy with CloudFormation, naming what is missing, instead of hanging it', async () => {
    const spy = answers();
    expect(await tileJsonMirror(deploy, context)).toEqual({ status: 'FAILED' });
    expect(answered(spy)).toMatchObject({
      Status: 'FAILED',
      Reason: expect.stringContaining(API_ENV.tileBucket),
    });
  });

  it('answers a delete without copying anything, logging one JSON line and never the URL', async () => {
    const spy = answers();
    const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const del = { ...deploy, RequestType: 'Delete', PhysicalResourceId: 'planet' };
    expect(await tileJsonMirror(del, context)).toEqual({ status: 'SUCCESS' });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(answered(spy).Status).toBe('SUCCESS');
    const lines = log.mock.calls.map(([line]) => JSON.parse(String(line)) as unknown);
    expect(lines).toEqual([expect.objectContaining({ msg: 'deploy copy', status: 'SUCCESS' })]);
    expect(JSON.stringify(log.mock.calls)).not.toContain(deploy.ResponseURL);
  });
});
