// The metrics Lambda (product order item 6, api-stack.ts): run daily by EventBridge, never behind
// a Function URL and never by another Lambda; it reads the product events, billing items and the
// beta list's index partition, and reads and writes only its own METRICS# partitions. No secret,
// no Scan, no email sending.
import { METRICS_PREFIX } from '@huntclub/club-data';
import { API_ENV, configParameterEnvVar, METRICS_CONFIG } from '../config';
import { dev } from '../config/dev';
import {
  BILLING_LEADING_KEYS,
  METRICS_BILLING_ACTIONS,
  METRICS_EVENT_ACTIONS,
  METRICS_LEADING_KEYS,
  METRICS_TABLE_ACTIONS,
  METRICS_WAITLIST_ACTIONS,
  METRICS_WAITLIST_LEADING_KEYS,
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
const statements = Object.values(t.findResources('AWS::IAM::Policy'))
  .filter((p) => JSON.stringify(p.Properties.Roles).includes('Metrics'))
  .flatMap((p) => p.Properties.PolicyDocument.Statement as Statement[]);
const [id, fn] = Object.entries(t.findResources('AWS::Lambda::Function')).find(([name]) =>
  name.startsWith('Metrics'),
)!;

describe('metrics Lambda', () => {
  it('has no Function URL, no secret, and only the internal-accounts list by NAME', () => {
    expect(JSON.stringify(t.findResources('AWS::Lambda::Url'))).not.toContain(id);
    expect(fn.Properties.Environment.Variables).toEqual({
      [API_ENV.envName]: dev.name,
      [API_ENV.tableName]: dev.clubTableName,
      [configParameterEnvVar('internalAccounts')]: '/hunt-club-mesh/dev/internal-accounts',
    });
    expect(METRICS_CONFIG).toEqual(['internalAccounts']);
    const other = statements.filter((s) => !actionsOf(s).every((a) => a.startsWith('dynamodb:')));
    expect(other.flatMap(actionsOf)).toEqual(['ssm:GetParameter']);
  });
});

describe('metrics Lambda schedule', () => {
  it('runs once a day on an EventBridge rule (pay per use), after the day it counts', () => {
    const rules = Object.values(t.findResources('AWS::Events::Rule')).filter((rule) =>
      JSON.stringify(rule.Properties.Targets).includes(id),
    );
    expect(rules).toHaveLength(1);
    expect(rules[0]!.Properties.ScheduleExpression).toBe('cron(17 6 * * ? *)');
    // Nothing invokes it but its schedule.
    const invokers = Object.values(t.findResources('AWS::IAM::Policy'))
      .flatMap((p) => p.Properties.PolicyDocument.Statement as Statement[])
      .filter((s) => actionsOf(s).includes('lambda:InvokeFunction'))
      .filter((s) => JSON.stringify(s.Resource).includes(id));
    expect(invokers).toHaveLength(0);
  });
});

describe('metrics Lambda access', () => {
  it('reads events, billing items and the beta list, and writes only its METRICS# partitions', () => {
    const ddb = statements.filter((s) => actionsOf(s).some((a) => a.startsWith('dynamodb:')));
    expect(ddb.every((s) => s.Effect === 'Allow' && s.Condition !== undefined)).toBe(true);
    const leadingKeys = (s: Statement) =>
      (s.Condition as Record<string, Record<string, string[]>>)['ForAllValues:StringLike']![
        'dynamodb:LeadingKeys'
      ];
    expect(ddb.map((s) => [actionsOf(s), leadingKeys(s)])).toEqual([
      [METRICS_EVENT_ACTIONS, PRODUCT_EVENT_DAY_LEADING_KEYS],
      [METRICS_BILLING_ACTIONS, BILLING_LEADING_KEYS],
      [METRICS_WAITLIST_ACTIONS, METRICS_WAITLIST_LEADING_KEYS],
      [METRICS_TABLE_ACTIONS, METRICS_LEADING_KEYS],
    ]);
    // The beta list's Query is on GSI1 only; the rest on the table.
    expect(JSON.stringify(ddb[2]!.Resource)).toContain('/index/GSI1');
    expect(METRICS_WAITLIST_LEADING_KEYS).toEqual(['SITE_FORMS#WAITLIST']);
    expect(METRICS_LEADING_KEYS).toEqual([`${METRICS_PREFIX}*`]);
    const writes = ddb.filter((s) => actionsOf(s).includes('dynamodb:PutItem'));
    expect(writes.map(leadingKeys)).toEqual([METRICS_LEADING_KEYS]);
    expect(ddb.flatMap(actionsOf).some((a) => /Scan|Batch|UpdateItem|DeleteItem/.test(a))).toBe(
      false,
    );
    expect(statements.flatMap(actionsOf).some((a) => a.startsWith('ses:'))).toBe(false);
  });
});
