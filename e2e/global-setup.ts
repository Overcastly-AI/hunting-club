// Runs once before the job tests: makes the sample invite links (./make-invites.ts, through the
// repo's TypeScript runner) and hands them to every worker in SAMPLE_INVITES_ENV (./invites.ts).
// Once here, not per worker: parallel workers would each rebuild the same runner output.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SAMPLE_INVITES_ENV } from './invites';

export default function globalSetup() {
  const out = execFileSync('node', ['../scripts/run-ts.mjs', 'make-invites.ts'], {
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    encoding: 'utf8',
  });
  process.env[SAMPLE_INVITES_ENV] = out.trim().split('\n').at(-1);
}
