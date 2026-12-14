// What the api stack's Lambdas may touch: the club API's operator allow-list, item and query access
// and user pool; the webhook's billing partitions; and what the club API is denied (visit counts,
// rate-limit salts, billing writes), with street addresses looked up in its own Lambda.
import { Match } from 'aws-cdk-lib/assertions';
import {
  PARTITION_PREFIXES,
  PRODUCT_EVENT_PREFIXES,
  RATE_SALT_PREFIXES,
} from '@huntclub/club-data';
import { GEOCODE } from '@huntclub/shared';
import { configParameterName } from '../config';
import { dev } from '../config/dev';
import {
  BILLING_LEADING_KEYS,
  CLUB_API_DENIED_BILLING_ACTIONS,
  CLUB_API_TABLE_ACTIONS,
  CLUB_API_USER_POOL_ACTIONS,
  PRODUCT_EVENT_DAY_ACTIONS,
  PRODUCT_EVENT_DAY_LEADING_KEYS,
  RATE_SALT_LEADING_KEYS,
  SITE_ANALYTICS_LEADING_KEYS,
} from '../src/stacks/api-permissions';
import { actionsOf, clubTableArn, statements, t, templates } from './api-template';

/** The club API's conditioned table statements: its Denies (billing, visit counts, salts). */
const clubApiDenies = () =>
  statements('ClubApi').filter(
    (s) => s.Condition !== undefined && actionsOf(s).some((a) => a.startsWith('dynamodb:')),
  );

describe('api stack', () => {
  it('lets the club API read the operator allow-list with GetParameter only, creating no parameter', () => {
    const name = configParameterName(dev.name, 'operatorSubs');
    expect(name).toBe('/hunt-club-mesh/dev/operator-subs');
    const reads = statements('ClubApi').filter((s) => JSON.stringify(s.Resource).includes(name));
    expect(reads).toHaveLength(1);
    expect(actionsOf(reads[0]!)).toEqual(['ssm:GetParameter']);
    // Created outside CDK (its value stays out of the repo), so no stack makes one.
    for (const template of Object.values(templates)) {
      template.resourceCountIs('AWS::SSM::Parameter', 0);
    }
  });

  it('gives the club API item and query access only: no Scan, no Batch, no streams, no table admin', () => {
    const clubApi = statements('ClubApi').filter(
      (s) => s.Condition === undefined && actionsOf(s).some((a) => a.startsWith('dynamodb:')),
    );
    expect(clubApi).toHaveLength(1);
    expect(clubApi[0]!.Effect).toBe('Allow');
    expect(actionsOf(clubApi[0]!).sort()).toEqual([...CLUB_API_TABLE_ACTIONS].sort());
    expect(actionsOf(clubApi[0]!).some((a) => /Scan|Batch|Stream|Table/.test(a))).toBe(false);
    expect(clubApi[0]!.Resource).toEqual([clubTableArn(), clubTableArn('/index/*')]);
  });

  it('lets the club API delete and read an account in the referenced user pool, nothing else there', () => {
    const pool = statements().filter((s) => actionsOf(s).some((a) => a.startsWith('cognito-idp:')));
    expect(pool).toHaveLength(1);
    expect(pool[0]!.Effect).toBe('Allow');
    // DELETE /me deletes the sign-in; product events read an account's email and creation date.
    expect(CLUB_API_USER_POOL_ACTIONS).toEqual([
      'cognito-idp:AdminDeleteUser',
      'cognito-idp:AdminGetUser',
    ]);
    expect(actionsOf(pool[0]!).sort()).toEqual([...CLUB_API_USER_POOL_ACTIONS].sort());
    expect(JSON.stringify(pool[0]!.Resource)).toContain(`userpool/${dev.cognito.userPoolId}`);
    expect(statements('ClubApi')).toContainEqual(pool[0]);
    // Referenced, never created: the data stack owns the pool.
    t.resourceCountIs('AWS::Cognito::UserPool', 0);
  });
});

describe('api stack', () => {
  it('limits the webhook to billing partitions of the table, and PutItem of its billing events', () => {
    const conditioned = statements('StripeWebhook').filter(
      (s) => s.Condition !== undefined && actionsOf(s).some((a) => a.startsWith('dynamodb:')),
    );
    expect(conditioned).toHaveLength(2);
    const leading = (s: (typeof conditioned)[number]) =>
      JSON.stringify(s.Condition).includes(PRODUCT_EVENT_PREFIXES.day);
    const [events, billing] = [conditioned.filter(leading), conditioned.filter((s) => !leading(s))];
    expect(billing[0]?.Effect).toBe('Allow');
    expect(billing[0]?.Condition).toEqual({
      'ForAllValues:StringLike': {
        'dynamodb:LeadingKeys': Object.values(PARTITION_PREFIXES).map((p) => `${p}*`),
      },
    });
    expect(actionsOf(billing[0]!).every((a) => !/Scan|Query|Delete|Batch/.test(a))).toBe(true);
    expect(billing[0]!.Resource).toEqual(clubTableArn());
    expect(events[0]?.Effect).toBe('Allow');
    expect(actionsOf(events[0]!)).toEqual(PRODUCT_EVENT_DAY_ACTIONS);
    expect(events[0]?.Condition).toEqual({
      'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': PRODUCT_EVENT_DAY_LEADING_KEYS },
    });
    expect(events[0]!.Resource).toEqual(clubTableArn());
    // Nothing else may touch the table unconditioned.
    expect(
      statements('StripeWebhook').filter(
        (s) => s.Condition === undefined && actionsOf(s).some((a) => a.startsWith('dynamodb:')),
      ),
    ).toEqual([]);
  });
});

describe('api stack', () => {
  it('denies the club API every write to the visit counts (only the site-forms Lambda adds)', () => {
    const conditioned = clubApiDenies();
    expect(conditioned).toHaveLength(3);
    expect(conditioned.every((s) => s.Effect === 'Deny')).toBe(true);
    const deny = conditioned.find(
      (s) =>
        JSON.stringify(s.Condition) ===
        JSON.stringify({
          'ForAnyValue:StringLike': { 'dynamodb:LeadingKeys': SITE_ANALYTICS_LEADING_KEYS },
        }),
    )!;
    expect(deny.Effect).toBe('Deny');
    expect(deny.Resource).toEqual(clubTableArn());
    expect(actionsOf(deny).sort()).toEqual([...CLUB_API_DENIED_BILLING_ACTIONS].sort());
  });

  it('denies the club API every action on the rate-limit salts (only the site-forms Lambda uses them)', () => {
    const deny = clubApiDenies().find(
      (s) =>
        JSON.stringify(s.Condition) ===
        JSON.stringify({
          'ForAnyValue:StringLike': { 'dynamodb:LeadingKeys': RATE_SALT_LEADING_KEYS },
        }),
    )!;
    expect(deny.Effect).toBe('Deny');
    expect(deny.Resource).toEqual(clubTableArn());
    expect(actionsOf(deny).sort()).toEqual([...CLUB_API_TABLE_ACTIONS].sort());
    expect(RATE_SALT_LEADING_KEYS).toEqual(Object.values(RATE_SALT_PREFIXES).map((p) => `${p}*`));
  });
});

describe('api stack', () => {
  it('denies the club API every write to billing partitions (only the webhook writes them)', () => {
    const deny = clubApiDenies().find((s) =>
      JSON.stringify(s.Condition).includes(BILLING_LEADING_KEYS[0]!),
    )!;
    expect(deny.Effect).toBe('Deny');
    expect(deny.Resource).toEqual(clubTableArn());
    expect(deny.Condition).toEqual({
      'ForAnyValue:StringLike': { 'dynamodb:LeadingKeys': BILLING_LEADING_KEYS },
    });
    expect(BILLING_LEADING_KEYS).toEqual(Object.values(PARTITION_PREFIXES).map((p) => `${p}*`));
    // Every write the club API is allowed is denied there; reads and checks stay allowed.
    const writes = CLUB_API_TABLE_ACTIONS.filter((a) => /Put|Update|Delete|Write/.test(a));
    expect(writes.every((a) => actionsOf(deny).includes(a))).toBe(true);
    expect(actionsOf(deny).sort()).toEqual([...CLUB_API_DENIED_BILLING_ACTIONS].sort());
    expect(actionsOf(deny)).not.toContain('dynamodb:GetItem');
    expect(actionsOf(deny)).not.toContain('dynamodb:ConditionCheckItem');
  });

  it('looks up street addresses in the club API Lambda itself: no new resource, room for the Census', () => {
    // The geocode route (web admin address search) is one more route on the same pay-per-use
    // Function URL: still six Lambdas (with the site forms', comp plans' and metrics') and three
    // URLs, no API Gateway, nothing always on.
    t.resourceCountIs('AWS::Lambda::Function', 6);
    t.resourceCountIs('AWS::Lambda::Url', 3);
    const [, fn] = Object.entries(t.findResources('AWS::Lambda::Function')).find(([id]) =>
      id.startsWith('ClubApi'),
    )!;
    // The route gives up on the Census well before the Lambda times out, so it answers 502.
    expect(fn.Properties.Timeout * 1000).toBeGreaterThan(GEOCODE.upstreamTimeoutMs + 2_000);
    expect(fn.Properties.ReservedConcurrentExecutions).toBeUndefined();
    // A GET with the bearer token from the admin's origin (CORS on the Function URL).
    t.hasResourceProperties('AWS::Lambda::Url', {
      Cors: Match.objectLike({
        AllowOrigins: [`https://${dev.domainName}`],
        AllowMethods: ['*'],
        AllowHeaders: Match.arrayWith(['authorization']),
      }),
    });
  });
});
