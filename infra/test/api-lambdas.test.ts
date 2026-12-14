// The api stack's site-forms Lambda (its table partitions, visit counts, rate-limit salt and origin)
// and map-pack builder (on demand, its pack files, its records, and who starts it).
import { Match } from 'aws-cdk-lib/assertions';
import {
  PRODUCT_EVENT_PREFIXES,
  RATE_SALT_PREFIXES,
  SITE_ANALYTICS_PREFIXES,
  SITE_FORM_PREFIXES,
} from '@huntclub/club-data';
import { MAP_PACK_BUILD, MAP_PACKS_PREFIX } from '@huntclub/shared/maps';
import {
  API_ENV,
  CLUB_DATA_CONFIG,
  MAP_PACK_BUILDER_SECRETS,
  configParameterEnvVar,
  secretParameterEnvVar,
} from '../config';
import { dev } from '../config/dev';
import {
  BILLING_LEADING_KEYS,
  MAP_PACK_BUILDER_TABLE_ACTIONS,
  PRODUCT_EVENT_DAY_ACTIONS,
  PRODUCT_EVENT_DAY_LEADING_KEYS,
  RATE_SALT_LEADING_KEYS,
  RATE_SALT_TABLE_ACTIONS,
  SITE_ANALYTICS_LEADING_KEYS,
  SITE_ANALYTICS_TABLE_ACTIONS,
  SITE_FORM_LEADING_KEYS,
  SITE_FORMS_TABLE_ACTIONS,
} from '../src/stacks/api-permissions';
import { actionsOf, clubTableArn, statements, t } from './api-template';

const tableStatements = () =>
  statements('SiteForms').filter((s) => actionsOf(s).some((a) => a.startsWith('dynamodb:')));

const builder = () => {
  const fns = t.findResources('AWS::Lambda::Function', {
    Properties: { Timeout: MAP_PACK_BUILD.timeoutSeconds },
  });
  expect(Object.keys(fns)).toHaveLength(1);
  return Object.entries(fns)[0]!;
};

const s3Statements = (role: 'ClubApi' | 'MapPackBuilder') =>
  statements(role).filter((s) => actionsOf(s).some((a) => a.startsWith('s3:')));

/** The role's pack file removal: delete and list, each only under packs/. */
const expectPackFileRemoval = (s3: ReturnType<typeof s3Statements>) => {
  const deletes = s3.filter((s) => actionsOf(s).some((a) => a.startsWith('s3:DeleteObject')));
  const lists = s3.filter((s) => actionsOf(s).includes('s3:ListBucket'));
  expect([deletes.length, lists.length]).toEqual([1, 1]);
  expect(actionsOf(deletes[0]!).every((a) => /^s3:DeleteObject/.test(a))).toBe(true);
  expect(JSON.stringify(deletes[0]!.Resource)).toContain(`/${MAP_PACKS_PREFIX}*`);
  expect(actionsOf(lists[0]!)).toEqual(['s3:ListBucket']);
  expect(lists[0]!.Condition).toEqual({
    StringLike: { 's3:prefix': [`${MAP_PACKS_PREFIX}*`] },
  });
  return s3.filter((s) => !deletes.includes(s) && !lists.includes(s));
};

describe('api stack', () => {
  describe('site forms', () => {
    it('may only PutItem and Query, only the site-form partitions of the shared table: no Scan, no Get, no admin list yet', () => {
      const table = tableStatements().filter((s) =>
        JSON.stringify(s.Condition).includes(SITE_FORM_LEADING_KEYS[0]!),
      );
      expect(table).toHaveLength(1);
      expect(table[0]!.Effect).toBe('Allow');
      expect(actionsOf(table[0]!).sort()).toEqual([...SITE_FORMS_TABLE_ACTIONS].sort());
      expect(
        SITE_FORMS_TABLE_ACTIONS.every((a) =>
          ['dynamodb:PutItem', 'dynamodb:GetItem', 'dynamodb:Query'].includes(a),
        ),
      ).toBe(true);
      expect(
        actionsOf(table[0]!).some((a) => /Scan|Batch|Update|Delete|Stream|Table|\*/.test(a)),
      ).toBe(false);
      // The shared table (owned by the data stack), not its indexes, and no table of its own.
      expect(table[0]!.Resource).toEqual(clubTableArn());
      t.resourceCountIs('AWS::DynamoDB::Table', 0);
      expect(table[0]!.Condition).toEqual({
        'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': SITE_FORM_LEADING_KEYS },
      });
      expect(SITE_FORM_LEADING_KEYS).toEqual(Object.values(SITE_FORM_PREFIXES).map((p) => `${p}*`));
      // Nothing in the API stack may Scan the table (a read-only admin list is a follow-up).
      expect(statements().some((s) => actionsOf(s).some((a) => /Scan/.test(a)))).toBe(false);
    });

    it('keeps its partitions apart from billing and club items', () => {
      for (const prefix of [
        ...Object.values(SITE_FORM_PREFIXES),
        ...Object.values(SITE_ANALYTICS_PREFIXES),
        ...Object.values(RATE_SALT_PREFIXES),
      ]) {
        expect(BILLING_LEADING_KEYS.some((k) => prefix.startsWith(k.slice(0, -1)))).toBe(false);
        expect(prefix.startsWith('CLUB#')).toBe(false);
      }
    });
  });
});

describe('api stack', () => {
  describe('site forms', () => {
    it('may only add (UpdateItem) to the visit-count partitions, and has no other table statement', () => {
      const all = tableStatements();
      expect(all).toHaveLength(3);
      const counts = all.find((s) =>
        JSON.stringify(s.Condition).includes(SITE_ANALYTICS_LEADING_KEYS[0]!),
      )!;
      expect(counts.Effect).toBe('Allow');
      expect(actionsOf(counts)).toEqual(['dynamodb:UpdateItem']);
      expect(SITE_ANALYTICS_TABLE_ACTIONS).toEqual(['dynamodb:UpdateItem']);
      expect(counts.Resource).toEqual(clubTableArn());
      expect(counts.Condition).toEqual({
        'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': SITE_ANALYTICS_LEADING_KEYS },
      });
      expect(SITE_ANALYTICS_LEADING_KEYS).toEqual(
        Object.values(SITE_ANALYTICS_PREFIXES).map((p) => `${p}*`),
      );
      // Neither statement reaches the other's partitions.
      for (const key of SITE_ANALYTICS_LEADING_KEYS)
        expect(SITE_FORM_LEADING_KEYS).not.toContain(key);
    });

    it('may only read or make (GetItem, PutItem) the daily rate-limit salt', () => {
      const salts = tableStatements().find((s) =>
        JSON.stringify(s.Condition).includes(RATE_SALT_LEADING_KEYS[0]!),
      )!;
      expect(salts.Effect).toBe('Allow');
      expect(actionsOf(salts).sort()).toEqual(['dynamodb:GetItem', 'dynamodb:PutItem']);
      expect(RATE_SALT_TABLE_ACTIONS.sort()).toEqual(['dynamodb:GetItem', 'dynamodb:PutItem']);
      expect(salts.Resource).toEqual(clubTableArn());
      expect(salts.Condition).toEqual({
        'ForAllValues:StringLike': { 'dynamodb:LeadingKeys': RATE_SALT_LEADING_KEYS },
      });
      for (const key of RATE_SALT_LEADING_KEYS) {
        expect([...SITE_FORM_LEADING_KEYS, ...SITE_ANALYTICS_LEADING_KEYS]).not.toContain(key);
      }
    });
  });
});

describe('api stack', () => {
  describe('site forms', () => {
    it('takes POST from the site origin only, with no sign-in, and reads no secrets', () => {
      t.hasResourceProperties('AWS::Lambda::Url', {
        AuthType: 'NONE',
        TargetFunctionArn: { 'Fn::GetAtt': [Match.stringLikeRegexp('^SiteForms'), 'Arn'] },
        Cors: {
          AllowOrigins: [`https://${dev.domainName}`],
          AllowMethods: ['POST'],
          AllowHeaders: ['content-type'],
        },
      });
      t.hasResourceProperties('AWS::Lambda::Function', {
        Environment: {
          Variables: { [API_ENV.envName]: dev.name, [API_ENV.tableName]: dev.clubTableName },
        },
      });
      expect(
        statements('SiteForms').some((s) =>
          actionsOf(s).some((a) => /^(ssm|kms|s3|lambda):/.test(a)),
        ),
      ).toBe(false);
    });
  });
});

describe('api stack', () => {
  describe('map-pack builder', () => {
    it('runs on demand only: no Function URL, no schedule, bounded by a timeout', () => {
      const [id, fn] = builder();
      expect(id).toMatch(/^MapPackBuilder/);
      expect(fn.Properties.Environment.Variables).toEqual({
        [API_ENV.envName]: dev.name,
        [API_ENV.tableName]: dev.clubTableName,
        // The web stack's bucket, so CloudFront serves packs from the site domain.
        [API_ENV.mapPackBucket]: { 'Fn::ImportValue': expect.stringContaining('SiteBucket') },
        [API_ENV.webOrigin]: `https://${dev.domainName}`,
        // map_pack_built: the NAMES of the userHash key and of the lists, never their values.
        [secretParameterEnvVar('eventUserKey')]: '/hunt-club-mesh/dev/event-user-key',
        [configParameterEnvVar('internalAccounts')]: '/hunt-club-mesh/dev/internal-accounts',
        [configParameterEnvVar('operatorSubs')]: '/hunt-club-mesh/dev/operator-subs',
      });
      expect(MAP_PACK_BUILDER_SECRETS).toEqual(['eventUserKey']);
      expect(CLUB_DATA_CONFIG).toEqual(['operatorSubs', 'internalAccounts']);
      const urlTargets = JSON.stringify(
        Object.values(t.findResources('AWS::Lambda::Url')).map(
          (u) => u.Properties.TargetFunctionArn,
        ),
      );
      expect(urlTargets).not.toContain(id);
      // The schedules are the comp plans' and the metrics' (compPlans.test.ts, metrics.test.ts),
      // never the builder's.
      const ruleTargets = JSON.stringify(t.findResources('AWS::Events::Rule'));
      expect(ruleTargets).not.toContain(id);
      // The shared tile cap (MAP_PACK_LIMITS) assumes exactly this timeout.
      expect(fn.Properties.Timeout).toBe(MAP_PACK_BUILD.timeoutSeconds);
      // Never retried; no reserved concurrency (a table lock serializes builds).
      expect(fn.Properties.ReservedConcurrentExecutions).toBeUndefined();
      t.hasResourceProperties('AWS::Lambda::EventInvokeConfig', {
        MaximumRetryAttempts: 0,
        MaximumEventAgeInSeconds: MAP_PACK_BUILD.lockSeconds,
      });
    });
  });
});

describe('api stack', () => {
  describe('map-pack builder', () => {
    it('writes, lists and deletes only under packs/ (a pack deleted while it built)', () => {
      const writes = expectPackFileRemoval(s3Statements('MapPackBuilder'));
      expect(writes).toHaveLength(1);
      expect(actionsOf(writes[0]!).every((a) => /^s3:(PutObject|Abort)/.test(a))).toBe(true);
      expect(JSON.stringify(writes[0]!.Resource)).toContain(`/${MAP_PACKS_PREFIX}*`);
      // Never reads anything in the bucket.
      expect(
        s3Statements('MapPackBuilder')
          .flatMap(actionsOf)
          .some((a) => /Get/.test(a)),
      ).toBe(false);
    });

    it('lets the club API list and delete pack files only under packs/ (a deleted property’s)', () => {
      // Nothing else: never read, write or touch anything else in the bucket.
      expect(expectPackFileRemoval(s3Statements('ClubApi'))).toEqual([]);
    });

    it('can be started only by the club API, which knows its name', () => {
      const invokers = statements().filter(
        (s) =>
          actionsOf(s).includes('lambda:InvokeFunction') &&
          JSON.stringify(s.Resource).includes('MapPackBuilder'),
      );
      expect(invokers).toHaveLength(1);
      expect(statements('ClubApi')).toContainEqual(invokers[0]);
      expect(JSON.stringify(invokers[0]!.Resource)).toContain('MapPackBuilder');
    });
  });
});

describe('api stack', () => {
  describe('map-pack builder', () => {
    it('records packs with item access only, and map_pack_built only in the events’ days', () => {
      const ddb = statements('MapPackBuilder').filter((s) =>
        actionsOf(s).some((a) => a.startsWith('dynamodb:')),
      );
      expect(ddb).toHaveLength(2);
      const [events, packs] = [ddb.filter((s) => s.Condition), ddb.filter((s) => !s.Condition)];
      expect(actionsOf(packs[0]!).sort()).toEqual([...MAP_PACK_BUILDER_TABLE_ACTIONS].sort());
      expect(actionsOf(events[0]!)).toEqual(PRODUCT_EVENT_DAY_ACTIONS);
      expect(PRODUCT_EVENT_DAY_ACTIONS).toEqual(['dynamodb:PutItem']);
      expect(events[0]!.Condition).toEqual({
        'ForAllValues:StringLike': {
          'dynamodb:LeadingKeys': [`${PRODUCT_EVENT_PREFIXES.day}*`],
        },
      });
      expect(PRODUCT_EVENT_DAY_LEADING_KEYS).toEqual(['EVENTS#*']);
    });
  });
});
