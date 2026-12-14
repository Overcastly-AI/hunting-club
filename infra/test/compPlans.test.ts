// The comp-plans Lambda (product order item 9, api-stack.ts): run by the club API for an
// operator's grant and hourly by EventBridge, never behind a Function URL; it may write billing
// partitions (the club API may not), read only the club item, and record its events.
import { PARTITION_PREFIXES } from '@huntclub/club-data';
import {
  API_ENV,
  COMP_PLANS_SECRETS,
  configParameterEnvVar,
  secretParameterEnvVar,
} from '../config';
import { dev } from '../config/dev';
import {
  BILLING_LEADING_KEYS,
  CLUB_LEADING_KEYS,
  COMP_PLANS_CLUB_ACTIONS,
  COMP_PLANS_TABLE_ACTIONS,
  PRODUCT_EVENT_DAY_ACTIONS,
  PRODUCT_EVENT_DAY_LEADING_KEYS,
} from '../src/stacks/api-permissions';
import { synthTemplates } from './helpers';

const t = synthTemplates().api;

type Statement = {
  Effect: string;
  Action: string | string[];
  Resource: unknown;
  Condition?: unknown;
};
const actionsOf = (s: Statement) => [s.Action].flat();
const statements = (role: string) =>
  Object.values(t.findResources('AWS::IAM::Policy'))
    .filter((p) => JSON.stringify(p.Properties.Roles).includes(role))
    .flatMap((p) => p.Properties.PolicyDocument.Statement as Statement[]);
const [id, fn] = Object.entries(t.findResources('AWS::Lambda::Function')).find(([name]) =>
  name.startsWith('CompPlans'),
)!;

describe('comp-plans Lambda', () => {
  it('has no Function URL, and its settings by NAME only', () => {
    const urls = JSON.stringify(t.findResources('AWS::Lambda::Url'));
    expect(urls).not.toContain(id);
    expect(fn.Properties.Environment.Variables).toEqual({
      [API_ENV.envName]: dev.name,
      [API_ENV.tableName]: dev.clubTableName,
      [secretParameterEnvVar('eventUserKey')]: '/hunt-club-mesh/dev/event-user-key',
      [configParameterEnvVar('internalAccounts')]: '/hunt-club-mesh/dev/internal-accounts',
      [configParameterEnvVar('operatorSubs')]: '/hunt-club-mesh/dev/operator-subs',
    });
    expect(COMP_PLANS_SECRETS).toEqual(['eventUserKey']);
  });

  it('runs hourly on an EventBridge rule (pay per use, no always-on compute)', () => {
    const rules = Object.values(t.findResources('AWS::Events::Rule')).filter((rule) =>
      JSON.stringify(rule.Properties.Targets).includes(id),
    );
    expect(rules).toHaveLength(1);
    expect(rules[0]!.Properties.ScheduleExpression).toBe('rate(1 hour)');
  });
});

describe('comp-plans Lambda access', () => {
  it('is invoked by the club API, which knows its name', () => {
    const invokers = Object.values(t.findResources('AWS::IAM::Policy'))
      .flatMap((p) => p.Properties.PolicyDocument.Statement as Statement[])
      .filter(
        (s) =>
          actionsOf(s).includes('lambda:InvokeFunction') && JSON.stringify(s.Resource).includes(id),
      );
    expect(invokers).toHaveLength(1);
    expect(statements('ClubApi')).toContainEqual(invokers[0]);
    t.hasResourceProperties('AWS::Lambda::Function', {
      Environment: { Variables: { [API_ENV.compPlans]: { Ref: id } } },
    });
  });

  it('writes only billing partitions, reads only the club item, and records only its events', () => {
    const ddb = statements('CompPlans').filter((s) =>
      actionsOf(s).some((a) => a.startsWith('dynamodb:')),
    );
    expect(ddb.every((s) => s.Effect === 'Allow' && s.Condition !== undefined)).toBe(true);
    const leadingKeys = (s: Statement) =>
      (s.Condition as Record<string, Record<string, string[]>>)['ForAllValues:StringLike']![
        'dynamodb:LeadingKeys'
      ];
    expect(ddb.map((s) => [actionsOf(s), leadingKeys(s)])).toEqual([
      [COMP_PLANS_TABLE_ACTIONS, BILLING_LEADING_KEYS],
      [COMP_PLANS_CLUB_ACTIONS, CLUB_LEADING_KEYS],
      [PRODUCT_EVENT_DAY_ACTIONS, PRODUCT_EVENT_DAY_LEADING_KEYS],
    ]);
    expect(BILLING_LEADING_KEYS).toEqual(Object.values(PARTITION_PREFIXES).map((p) => `${p}*`));
    expect(CLUB_LEADING_KEYS).toEqual(['CLUB#*']);
    expect(ddb.flatMap(actionsOf).some((a) => /Scan|Batch|UpdateItem/.test(a))).toBe(false);
  });
});
