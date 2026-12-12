// Sample invite links for the job tests (./make-invites.ts, run once through the repo's
// TypeScript runner): the https link /join opens for a party invite and for a club invite.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const E2E = fileURLToPath(new URL('.', import.meta.url));

export const SAMPLE_INVITES = JSON.parse(
  execFileSync('node', ['../scripts/run-ts.mjs', 'make-invites.ts'], { cwd: E2E, encoding: 'utf8' })
    .trim()
    .split('\n')
    .at(-1)!,
) as Record<'party' | 'club', string>;

/** An invite's fragment (`#cs=…`), as /join gets it. */
export const inviteFragment = (kind: keyof typeof SAMPLE_INVITES) => {
  const url = SAMPLE_INVITES[kind];
  return url.slice(url.indexOf('#'));
};
