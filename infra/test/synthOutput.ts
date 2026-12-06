/**
 * Where the tests' synth output goes. Every CDK App with no outdir (the tests' `new App()`,
 * synthTemplates) synthesizes into a fresh `cdk.out*` folder under the OS temp folder, Lambda
 * bundles included, and never removes it. Jest's global setup points the temp folder of the run
 * (TMPDIR, which the workers inherit) at one folder of its own, and its global teardown removes
 * that folder, so a run leaves nothing behind.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Set while a run is going: its own temp folder (the teardown removes it). */
const RUN_DIR = 'HUNTCLUB_INFRA_TEST_TMPDIR';

export function setup(): void {
  const dir = mkdtempSync(join(tmpdir(), 'huntclub-infra-test-'));
  process.env[RUN_DIR] = dir;
  process.env.TMPDIR = dir;
}

export function teardown(): void {
  const dir = process.env[RUN_DIR];
  if (dir) rmSync(dir, { recursive: true, force: true });
}
