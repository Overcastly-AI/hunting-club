// The web stack's template for the web stack tests (synthesized once per test file), and its
// bucket deployments.
import { synthTemplates } from './helpers';

/** The dev web stack, as `cdk deploy` synthesizes it. */
export const t = synthTemplates().web;

/** The properties of every bucket deployment in `tpl` (the dev web stack by default). */
export const deployments = (tpl = t) =>
  Object.values(tpl.findResources('Custom::CDKBucketDeployment')).map((r) => r.Properties);
