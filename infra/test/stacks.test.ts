// Every stack's Lambdas and tags, cross-stack references, the club table keys and the app identity.
// By stack: web-stack and web-files, api-stack, api-access and api-lambdas, tiles.
import { Match } from 'aws-cdk-lib/assertions';
import { GSIS, TABLE_KEYS, TTL_ATTRIBUTE } from '@huntclub/club-data';
import { APP_ID } from '@huntclub/shared';
import { API_ENV, PROJECT } from '../config';
import { dev } from '../config/dev';
import { CDK_CONTEXT, synthTemplates } from './helpers';

const templates = synthTemplates();

describe('every stack', () => {
  it.each(Object.entries(templates))(
    '%s: Lambdas are Node 24 on arm64 with 14-day logs',
    (_, t) => {
      // Our Lambdas only: CDK's bucket-deployment helper is CDK-managed (Python); the
      // cost guard still checks its log retention.
      const ours = Object.entries(t.findResources('AWS::Lambda::Function')).filter(
        ([id]) => !id.startsWith('CustomCDKBucketDeployment'),
      );
      for (const [, fn] of ours) {
        expect(fn.Properties.Runtime).toBe('nodejs24.x');
        expect(fn.Properties.Architectures).toEqual(['arm64']);
      }
      for (const group of Object.values(t.findResources('AWS::Logs::LogGroup'))) {
        expect(group.Properties.RetentionInDays).toBe(14);
      }
    },
  );

  it.each(Object.entries(templates))('%s: taggable resources carry Project and Env', (_, t) => {
    const taggable = [
      'AWS::S3::Bucket',
      'AWS::CloudFront::Distribution',
      'AWS::Lambda::Function',
      'AWS::Logs::LogGroup',
      'AWS::IAM::Role',
    ];
    for (const type of taggable) {
      for (const resource of Object.values(t.findResources(type))) {
        expect(resource.Properties.Tags).toEqual(
          expect.arrayContaining([
            { Key: 'Project', Value: PROJECT },
            { Key: 'Env', Value: dev.name },
          ]),
        );
      }
    }
  });
});

it('keeps strong cross-stack references (the behaviour deployed so far)', () => {
  // Pinned in cdk.json: CDK's recommended default is moving to "weak", which would
  // change how the API stack reads the web bucket.
  expect(CDK_CONTEXT['@aws-cdk/core:defaultCrossStackReferences']).toBe('strong');
  templates.api.hasResourceProperties('AWS::Lambda::Function', {
    Environment: {
      Variables: Match.objectLike({
        [API_ENV.mapPackBucket]: { 'Fn::ImportValue': Match.stringLikeRegexp('SiteBucket') },
      }),
    },
  });
});

describe('club table keys (@huntclub/club-data)', () => {
  // The live table's key schema is immutable: these strings must never change.
  it('match the live table hunt-club-mesh-dev exactly', () => {
    expect(TABLE_KEYS).toEqual({ partitionKey: 'PK', sortKey: 'SK' });
    expect(GSIS).toEqual({
      gsi1: { indexName: 'GSI1', partitionKey: 'GSI1PK', sortKey: 'GSI1SK' },
    });
    expect(TTL_ATTRIBUTE).toBe('expiresAt');
  });
});

it('uses the app identity from @huntclub/shared', () => {
  expect(APP_ID).toBe('com.overcastly.huntclub');
});
