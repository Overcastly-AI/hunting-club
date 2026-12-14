// The api stack's template (with the others) for the api stack tests (synthesized once per test file), its IAM
// statements, and the club table's ARN.
import { synthTemplates } from './helpers';
import { dev } from '../config/dev';

/** Every dev stack, as `cdk deploy` synthesizes them, and the api stack. */
export const templates = synthTemplates();
export const t = templates.api;

/** The club table ARN as CDK synthesizes it (partition token, explicit account/region). */
export const clubTableArn = (suffix = '') => ({
  'Fn::Join': [
    '',
    [
      'arn:',
      { Ref: 'AWS::Partition' },
      `:dynamodb:${dev.region}:${dev.account}:table/${dev.clubTableName}${suffix}`,
    ],
  ],
});

/** An IAM policy statement as synthesized. */
export type Statement = {
  Effect: string;
  Action: string | string[];
  Resource: unknown;
  Condition?: unknown;
};

/** Policy statements, optionally only those attached to one Lambda's role (by logical id). */
export const statements = (
  lambda?: 'ClubApi' | 'StripeWebhook' | 'MapPackBuilder' | 'SiteForms' | 'CompPlans',
) =>
  Object.values(t.findResources('AWS::IAM::Policy'))
    .filter((p) => !lambda || JSON.stringify(p.Properties.Roles).includes(lambda))
    .flatMap((p) => p.Properties.PolicyDocument.Statement as Statement[]);

/** A statement's actions, as a list. */
export const actionsOf = (s: { Action: string | string[] }) => [s.Action].flat();
