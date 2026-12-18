import { APPLE_TEAM_ID, WEB_DOMAINS } from '@huntclub/shared/app';
import { CLOUD_ENVIRONMENTS } from '@huntclub/shared/cloud';
import { CLUB_STANDARD_PLAN_ID } from '@huntclub/club-data';
import { type EnvConfig, SUGGESTED_RESERVED_CONCURRENCY } from './types';

/**
 * The dev environment. Values from docs/STATUS.md "AWS environment (dev)" (2026-11-26).
 * This is the only place they appear; stacks receive them through EnvConfig.
 */
export const dev: EnvConfig = {
  name: 'dev',
  account: '054825383623',
  region: 'us-east-1',
  domainName: WEB_DOMAINS.dev,
  searchIndexing: false,
  hostedZoneId: 'Z041480814OY68TGPM84F',
  certificateArn:
    'arn:aws:acm:us-east-1:054825383623:certificate/ece3d63e-c299-4106-b448-88b7bb3dcb48',
  appLinks: {
    // Owner to supply: the EAS / Play signing SHA-256 fingerprints (Android app links).
    appleTeamId: APPLE_TEAM_ID,
    androidSha256CertFingerprints: [],
  },
  // Built by the owner's operator as CloudFormation stack HuntClubMeshDataDev (Retain).
  dataStackName: 'HuntClubMeshDataDev',
  clubTableName: 'hunt-club-mesh-dev',
  // Stripe test-mode Price ids per plan and billing interval (public, not secrets). Product
  // prod_VksfQAfNxwkK2B; amounts match CLUB_PRICING. Secrets are in SSM (infra/README.md).
  stripe: {
    prices: {
      [CLUB_STANDARD_PLAN_ID]: {
        month: 'price_1UjMuaCdk3GsFrgNYNX8mnlm',
        year: 'price_1UjMuaCdk3GsFrgNkA9D5acV',
      },
    },
  },
  // docs/STATUS.md requests #4 and #7: this org's ID-based OIDC subject for the dev environment.
  github: {
    oidcProviderArn: 'arn:aws:iam::054825383623:oidc-provider/token.actions.githubusercontent.com',
    oidcSubject: 'repo:Overcastly-AI@282247350/hunting-club@1472690296:environment:dev',
  },
  // Public ids shared with the app and web admin (one source: @huntclub/shared/cloud).
  cognito: {
    userPoolId: CLOUD_ENVIRONMENTS.dev.userPoolId,
    appClientId: CLOUD_ENVIRONMENTS.dev.appClientId,
    webClientId: CLOUD_ENVIRONMENTS.dev.webClientId,
  },
  // SEC-007: the account limit Security confirmed read-only (2026-12-18, get-account-settings:
  // ConcurrentExecutions 1000, UnreservedConcurrentExecutions 1000). Reserving 65 leaves 935.
  lambdaConcurrency: {
    accountLimit: 1000,
    reserved: SUGGESTED_RESERVED_CONCURRENCY,
  },
};
