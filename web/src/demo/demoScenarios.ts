// The demo's scenarios (/app/?demo=<scenario>): what demoServices sets up for each.

export const DEMO_SCENARIOS = [
  'trial',
  'freeTrial',
  'active',
  'ending',
  'pastDue',
  'canceled',
  'none',
  'noPlans',
  'noClub',
  'signedOut',
  'signUp',
  'loading',
  'slow',
  'alone',
  'noLine',
  'smallZone',
  'zoneProblem',
  'oneStand',
  'fiveStands',
  'member',
  'memberOneStand',
  'memberFiveStands',
  'operator',
  'operatorEmpty',
  'pilot',
  'comp',
  'clubs',
  'clubLimit',
] as const;
export type DemoScenario = (typeof DEMO_SCENARIOS)[number];

export const isDemoScenario = (value: string | null): value is DemoScenario =>
  (DEMO_SCENARIOS as readonly (string | null)[]).includes(value);
