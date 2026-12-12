// Security review fixes in the stacks: SEC-007 (public Function URLs: reserved concurrency once the
// account limit is known, and a failure alarm each) and log retention (Legal: at most 90 days,
// CloudFront access logs included).
import type { CfnElement, Stack } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import {
  type EnvConfig,
  PUBLIC_FUNCTIONS,
  reservedConcurrency,
  SUGGESTED_RESERVED_CONCURRENCY,
  UNRESERVED_CONCURRENCY_MINIMUM,
} from '../config';
import { dev } from '../config/dev';
import { FAILURE_ALARM } from '../src/constructs/failure-alarms';
import { ACCESS_LOG_EXPIRATION, LOG_RETENTION, LOG_RETENTION_CEILING_DAYS } from '../src/retention';
import { synthStacks } from './helpers';

/** CloudWatch's free tier: 10 alarm metrics a month, account-wide. */
const FREE_ALARM_METRICS = 10;

const stacks = synthStacks();
const api = Template.fromStack(stacks.api);

const logicalId = (stack: Stack, construct: { node: { defaultChild?: unknown } }) =>
  stack.getLogicalId(construct.node.defaultChild as CfnElement);

/** Each public function's synthesized properties, by name, for a config. */
function publicFunctionProps(overrides: Partial<EnvConfig> = {}) {
  const built = synthStacks(overrides);
  const functions = Template.fromStack(built.api).findResources('AWS::Lambda::Function');
  return {
    functions,
    byName: PUBLIC_FUNCTIONS.map(
      (name) =>
        [name, functions[logicalId(built.api, built.api.publicFunctions[name].function)]!] as const,
    ),
  };
}

describe('SEC-007: reserved concurrency on the public Function URL Lambdas', () => {
  it('is unset while the account limit is unconfirmed (dev), so the deploy cannot fail on it', () => {
    expect(dev.lambdaConcurrency).toBeUndefined();
    for (const fn of Object.values(api.findResources('AWS::Lambda::Function'))) {
      expect(fn.Properties.ReservedConcurrentExecutions).toBeUndefined();
    }
  });

  it('is the configured value once the account limit is set, on those three only', () => {
    const { functions, byName } = publicFunctionProps({
      lambdaConcurrency: { accountLimit: 1000, reserved: SUGGESTED_RESERVED_CONCURRENCY },
    });
    for (const [name, fn] of byName) {
      expect(fn.Properties.ReservedConcurrentExecutions).toBe(SUGGESTED_RESERVED_CONCURRENCY[name]);
    }
    // The map-pack builder stays in the shared pool.
    const reserved = Object.values(functions).filter(
      (fn) => fn.Properties.ReservedConcurrentExecutions !== undefined,
    );
    expect(reserved).toHaveLength(PUBLIC_FUNCTIONS.length);
  });

  it('is refused at synth when the account could not grant it (a new account limit of 10)', () => {
    const lambdaConcurrency = { accountLimit: 10, reserved: SUGGESTED_RESERVED_CONCURRENCY };
    expect(() => reservedConcurrency({ name: 'dev', lambdaConcurrency }, 'clubApi')).toThrow(
      new RegExp(`under ${UNRESERVED_CONCURRENCY_MINIMUM} unreserved`),
    );
    expect(() => synthStacks({ lambdaConcurrency })).toThrow(/Lambda would refuse the deploy/);
  });
});

type AlarmMetric = {
  Expression?: string;
  MetricStat?: { Metric: { MetricName: string }; Period: number; Stat: string };
};

describe('SEC-007: failure alarms on the public Function URL Lambdas', () => {
  const alarms = Object.values(api.findResources('AWS::CloudWatch::Alarm'));
  const topicRef = { Ref: logicalId(stacks.api, stacks.api.alarms.topic) };

  it.each(PUBLIC_FUNCTIONS)('alarm on %s errors or throttles, to the alarm topic', (name) => {
    const fnId = logicalId(stacks.api, stacks.api.publicFunctions[name].function);
    const own = alarms.filter((a) => JSON.stringify(a.Properties.Metrics).includes(fnId));
    expect(own).toHaveLength(1);
    const alarm = own[0]!.Properties;
    expect(alarm).toMatchObject({
      Threshold: FAILURE_ALARM.threshold,
      EvaluationPeriods: 1,
      ComparisonOperator: 'GreaterThanOrEqualToThreshold',
      TreatMissingData: 'notBreaching',
      AlarmActions: [topicRef],
    });
    const metrics = alarm.Metrics as AlarmMetric[];
    expect(metrics.find((m) => m.Expression)?.Expression).toBe('errors + throttles');
    const stats = metrics.flatMap((m) => (m.MetricStat ? [m.MetricStat] : []));
    expect(stats.map((m) => m.Metric.MetricName).sort()).toEqual(['Errors', 'Throttles']);
    for (const stat of stats) {
      expect(stat).toMatchObject({ Period: FAILURE_ALARM.period.toSeconds(), Stat: 'Sum' });
    }
  });

  it('notify over TLS only, and the configured email when there is one', () => {
    api.resourceCountIs('AWS::SNS::Subscription', 0);
    api.hasResourceProperties('AWS::SNS::TopicPolicy', {
      PolicyDocument: {
        Statement: Match.arrayWith([
          Match.objectLike({
            Effect: 'Deny',
            Condition: { Bool: { 'aws:SecureTransport': 'false' } },
          }),
        ]),
      },
    });
    const withEmail = Template.fromStack(synthStacks({ alarmEmail: 'alarms@example.com' }).api);
    withEmail.hasResourceProperties('AWS::SNS::Subscription', {
      Protocol: 'email',
      Endpoint: 'alarms@example.com',
    });
  });
});

it('keeps the alarms inside the free alarm allowance across every stack', () => {
  const metricCount = Object.values(stacks)
    .flatMap((s) => Object.values(Template.fromStack(s).findResources('AWS::CloudWatch::Alarm')))
    .reduce(
      (sum, a) =>
        sum +
        ((a.Properties.Metrics as AlarmMetric[] | undefined)?.filter((m) => m.MetricStat).length ??
          1),
      0,
    );
  expect(metricCount).toBe(2 * PUBLIC_FUNCTIONS.length);
  expect(metricCount).toBeLessThanOrEqual(FREE_ALARM_METRICS);
});

describe('log retention (Legal: at most 90 days)', () => {
  it('keeps every log group under the ceiling', () => {
    expect(Number(LOG_RETENTION)).toBeLessThanOrEqual(LOG_RETENTION_CEILING_DAYS);
    expect(ACCESS_LOG_EXPIRATION.toDays()).toBe(LOG_RETENTION_CEILING_DAYS);
  });

  it.each([
    ['web', stacks.web],
    ['tiles', stacks.tiles],
  ] as const)(
    'sends the %s distribution access logs to a private bucket that expires them at the ceiling',
    (_, stack) => {
      const t = Template.fromStack(stack);
      const distribution = Object.values(t.findResources('AWS::CloudFront::Distribution'))[0]!;
      const logging = distribution.Properties.DistributionConfig.Logging as {
        Bucket: { 'Fn::GetAtt': [string, string] };
        IncludeCookies?: boolean;
      };
      expect(logging.IncludeCookies).toBeFalsy();
      const [bucketId, attribute] = logging.Bucket['Fn::GetAtt'];
      expect(attribute).toBe('RegionalDomainName');
      const bucket = t.findResources('AWS::S3::Bucket')[bucketId]!;
      expect(bucket.DeletionPolicy).toBe('Retain');
      expect(bucket.Properties).toMatchObject({
        PublicAccessBlockConfiguration: {
          BlockPublicAcls: true,
          BlockPublicPolicy: true,
          IgnorePublicAcls: true,
          RestrictPublicBuckets: true,
        },
        OwnershipControls: { Rules: [{ ObjectOwnership: 'BucketOwnerPreferred' }] },
        LifecycleConfiguration: {
          Rules: [
            expect.objectContaining({
              ExpirationInDays: LOG_RETENTION_CEILING_DAYS,
              Status: 'Enabled',
            }),
          ],
        },
      });
    },
  );
});
