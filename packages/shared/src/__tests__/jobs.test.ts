// docs/JOBS.md, the jobs' one source: its budgets parse, and every job has the tests it lists
// (a web spec named after its ID for W and P, the app's entry-point test for A), every listed
// test exists, and no spec is left without its row.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { JOBS_DOC, jobById, parseBudget, parseJobs, readJobs } from '../jobs';

const ROOT = resolve(__dirname, '../../../..');
const JOBS = readJobs(ROOT);
const APP_TEST = 'app/src/navigation/__tests__/jobEntryPoints.test.tsx';
/** Where the app test's cases are written: the test itself and its table of app jobs. */
const APP_CASES = [APP_TEST, 'app/src/test-utils/appJobs.ts'];
/** The end-to-end specs' folders: the admin's jobs and the public site's. */
const SPEC_DIRS = { A: 'e2e/web', P: 'e2e/site' } as const;

describe('parseBudget', () => {
  it('gives every surface the same start, or each its own', () => {
    expect(parseBudget('2 / 4', ['W', 'P'])).toEqual({ start: { W: 2, P: 2 }, finish: 4 });
    expect(parseBudget('W 1, P 2, A 2 / 4', ['W', 'P', 'A'])).toEqual({
      start: { W: 1, P: 2, A: 2 },
      finish: 4,
    });
    expect(parseBudget('—', ['W'])).toBeNull();
  });

  it('refuses a budget it cannot read, or one missing a surface', () => {
    expect(() => parseBudget('two', ['W'])).toThrow('start / finish');
    expect(() => parseBudget('X 1 / 2', ['W'])).toThrow('<surface> <clicks>');
    expect(() => parseBudget('W 1 / 2', ['W', 'P'])).toThrow('no start for P');
  });
});

describe('parseJobs', () => {
  it('reads the table under its header and refuses one without it', () => {
    const md = [
      '| ID | Role | Job | Start | Entry | Budget | Surfaces | API | Tests |',
      '|---|---|---|---|---|---|---|---|---|',
      '| A15 | Admin | View harvests | My club | "Harvests" | 1 / 2 | W P | GET | [A15](../e2e/web/A15.spec.ts) |',
      '',
      'After the table.',
    ].join('\n');
    expect(parseJobs(md)).toEqual([
      {
        id: 'A15',
        role: 'Admin',
        job: 'View harvests',
        start: 'My club',
        entry: '"Harvests"',
        budget: { start: { W: 1, P: 1 }, finish: 2 },
        surfaces: ['W', 'P'],
        api: 'GET',
        tests: ['e2e/web/A15.spec.ts'],
      },
    ]);
    expect(() => parseJobs('| ID | Job |')).toThrow('No jobs table');
    expect(() => jobById([], 'A01')).toThrow(`A01 is not in ${JOBS_DOC}`);
  });
});

describe(JOBS_DOC, () => {
  it('has unique IDs and a budget for every admin, any-role and hunter job', () => {
    const ids = JOBS.map((job) => job.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const job of JOBS) if (!job.id.startsWith('P')) expect(job.budget).not.toBeNull();
  });

  it.each(JOBS.map((job) => [job.id, job] as const))('%s lists tests that exist', (_, job) => {
    expect(job.tests.length).toBeGreaterThan(0);
    for (const test of job.tests) expect(existsSync(join(ROOT, test))).toBe(true);
  });

  it('gives every web job a spec named after its ID, and every app job the entry-point test', () => {
    for (const job of JOBS) {
      const web = job.surfaces.some((s) => s !== 'A');
      const dir = SPEC_DIRS[job.id.startsWith('P') ? 'P' : 'A'];
      const spec = job.tests.find((t) => t.startsWith(`${dir}/${job.id}-`));
      expect([job.id, web ? spec?.endsWith('.spec.ts') : true]).toEqual([job.id, true]);
      expect([job.id, job.tests.includes(APP_TEST)]).toEqual([job.id, job.surfaces.includes('A')]);
    }
  });

  it('has a row for every web spec, and the app test has a case for every app job', () => {
    const listed = JOBS.flatMap((job) => job.tests);
    for (const dir of Object.values(SPEC_DIRS))
      for (const file of readdirSync(join(ROOT, dir))) expect(listed).toContain(`${dir}/${file}`);
    const appCases = APP_CASES.map((file) => readFileSync(join(ROOT, file), 'utf8')).join('\n');
    for (const job of JOBS.filter((j) => j.surfaces.includes('A')))
      expect([job.id, appCases.includes(`'${job.id}'`)]).toEqual([job.id, true]);
  });
});
