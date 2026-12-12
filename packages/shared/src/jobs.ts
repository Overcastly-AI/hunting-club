// The UI Director's jobs (docs/JOBS.md, the one source): each job's entry point, its click
// budget and the tests that prove it. The web end-to-end tests (e2e/) and the app's entry-point
// test read their budgets from here; the table's own test checks every listed test file exists.
// Node only (it reads the file): tests import it, never the app or a page.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Where a job is done: W the web admin at 1280, P the web admin at 375, A the phone app. */
export const JOB_SURFACES = ['W', 'P', 'A'] as const;
export type JobSurface = (typeof JOB_SURFACES)[number];

/** Clicks (or taps) to reach the job's entry point, per surface, and to finish it. */
export interface JobBudget {
  start: Partial<Record<JobSurface, number>>;
  finish: number;
}

export interface Job {
  /** A01, H03, P02. */
  id: string;
  role: string;
  /** What the person wants done. */
  job: string;
  /** Where they start. */
  start: string;
  /** The labelled controls that lead in. */
  entry: string;
  /** Null for a job with no budget (the public site's forms). */
  budget: JobBudget | null;
  surfaces: JobSurface[];
  api: string;
  /** The tests that prove the job, as repo paths. */
  tests: string[];
}

/** The table's path from the repo root. */
export const JOBS_DOC = 'docs/JOBS.md';

/** The columns, in order. */
const COLUMNS = ['ID', 'Role', 'Job', 'Start', 'Entry', 'Budget', 'Surfaces', 'API', 'Tests'];

const isSurface = (value: string): value is JobSurface =>
  (JOB_SURFACES as readonly string[]).includes(value);

/**
 * A budget cell: `2 / 4` (every surface starts in 2), `W 1, P 2, A 2 / 4` (per surface), or `—`
 * (none). The start covers each of the job's surfaces.
 */
export function parseBudget(cell: string, surfaces: readonly JobSurface[]): JobBudget | null {
  if (cell === '—') return null;
  const match = /^(.+?)\s*\/\s*(\d+)$/.exec(cell);
  if (!match) throw new Error(`Budget "${cell}" is not "start / finish"`);
  const [, startCell, finish] = match as unknown as [string, string, string];
  const start: JobBudget['start'] = {};
  if (/^\d+$/.test(startCell)) {
    for (const surface of surfaces) start[surface] = Number(startCell);
  } else {
    for (const part of startCell.split(',')) {
      const [surface, clicks] = part.trim().split(/\s+/);
      if (!surface || !isSurface(surface) || !/^\d+$/.test(clicks ?? ''))
        throw new Error(`Budget "${cell}": "${part.trim()}" is not "<surface> <clicks>"`);
      start[surface] = Number(clicks);
    }
  }
  for (const surface of surfaces)
    if (start[surface] === undefined)
      throw new Error(`Budget "${cell}" has no start for ${surface}`);
  return { start, finish: Number(finish) };
}

/** Splits a table row into its trimmed cells. */
const cells = (row: string) =>
  row
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.trim());

/** The jobs table in docs/JOBS.md (the one table whose header is COLUMNS). */
export function parseJobs(markdown: string): Job[] {
  const lines = markdown.split('\n');
  const header = lines.findIndex((line) => cells(line).join('|') === COLUMNS.join('|'));
  if (header < 0) throw new Error(`No jobs table with the columns ${COLUMNS.join(', ')}`);
  const jobs: Job[] = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.trim().startsWith('|')) break;
    const row = cells(line);
    if (row.length !== COLUMNS.length) throw new Error(`Row "${line}" has ${row.length} cells`);
    const [id, role, job, start, entry, budget, surfaceCell, api, tests] = row as [
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
      string,
    ];
    const surfaces = surfaceCell.split(/\s+/).filter(isSurface);
    jobs.push({
      id,
      role,
      job,
      start,
      entry,
      budget: parseBudget(budget, surfaces),
      surfaces,
      api,
      // Markdown links, relative to docs/: [label](../e2e/web/A03-….spec.ts).
      tests: [...tests.matchAll(/\]\(\.\.\/([^)]+)\)/g)].map((m) => m[1]!),
    });
  }
  return jobs;
}

/** The jobs table, read from the repo at `root`. */
export const readJobs = (root: string): Job[] =>
  parseJobs(readFileSync(join(root, JOBS_DOC), 'utf8'));

/** One job by its ID (throws for an ID the table does not have). */
export function jobById(jobs: readonly Job[], id: string): Job {
  const job = jobs.find((j) => j.id === id);
  if (!job) throw new Error(`${id} is not in ${JOBS_DOC}`);
  return job;
}
