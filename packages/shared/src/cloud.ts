// The club cloud's public identifiers per environment: the single source for the app,
// the web admin and infra. None of these are secrets (Cognito app clients have no
// secret; the API is public behind token checks).

import { BUILD_ENVIRONMENT } from './app';

export interface CloudEnvironment {
  readonly region: string;
  readonly userPoolId: string;
  /** Expo app client (USER_AUTH, email one-time code). */
  readonly appClientId: string;
  /** Web admin client; set once the operator creates it. */
  readonly webClientId?: string;
  /** Club API Function URL (no trailing slash); set once deployed. */
  readonly clubApiUrl?: string;
  /** Stripe webhook Function URL (no trailing slash); set once deployed. */
  readonly stripeWebhookUrl?: string;
  /**
   * The public site's forms Function URL (beta list and contact; no trailing slash); set once
   * deployed (CloudFormation output SiteFormsUrl). Until then the site's forms say they are not
   * open yet.
   */
  readonly siteFormsUrl?: string;
  /**
   * Public keys (base64url, Ed25519) whose signed entitlement tokens phones accept: the club API's
   * signing key (SSM `entitlement-signing-key`), and during a key change the old one too. None
   * until the operator creates the key: then no club features open on phones.
   */
  readonly entitlementKeys?: readonly string[];
}

export const CLOUD_ENVIRONMENTS = {
  dev: {
    region: 'us-east-1',
    userPoolId: 'us-east-1_0W2YbjVht',
    appClientId: '5dn1jcrnef1v6cfv6da0i7qtne',
    webClientId: '6mpfpr6nrdqddim7trfqckegu5',
    clubApiUrl: 'https://cmiavlwk3hqfou64bhxdbinhvm0rkxuj.lambda-url.us-east-1.on.aws',
    stripeWebhookUrl: 'https://ehbje6gqn4puhaukhpcke7drja0rajrt.lambda-url.us-east-1.on.aws',
    siteFormsUrl: 'https://tvbnexeidq5x4jxu4jmmfj4yay0sosld.lambda-url.us-east-1.on.aws',
    // The public half of /hunt-club-mesh/dev/entitlement-signing-key (JWK x).
    entitlementKeys: ['RKHpBzrUqr1bWwS_fHJ9HebdnLQRbyP4oFIxPofXCBU'],
  },
} as const satisfies Record<string, CloudEnvironment>;

export type CloudEnvironmentName = keyof typeof CLOUD_ENVIRONMENTS;

/** The builds' environment (BUILD_ENVIRONMENT in app.ts), which must be a cloud environment too. */
export const BUILD_CLOUD: CloudEnvironment =
  CLOUD_ENVIRONMENTS[BUILD_ENVIRONMENT satisfies CloudEnvironmentName];
