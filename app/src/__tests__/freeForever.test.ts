// Everything over the mesh is free forever (CLAUDE.md, product order item 9): the radio, chat,
// check-in, Ask for a Hand and overdue alerts never read the club's plan, so no plan (a lapsed
// subscription, or a pilot plan past its last day) can turn them off.
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { SRC, sourceFiles } from '../test-utils/sourceFiles';

const ROOT = join(SRC, '..', '..');

/** The mesh and safety code: the app's screens for them and the packages under them. */
const MESH_AND_SAFETY = [
  join(SRC, 'safety'),
  join(SRC, 'checkin'),
  join(SRC, 'chat'),
  join(SRC, 'radio'),
  join(ROOT, 'packages', 'mesh', 'src'),
  join(ROOT, 'packages', 'core', 'src'),
];

/** What reads the club's plan: the signed entitlement, its trust and the plan's status. */
const PLAN_GATE = /entitlement|hasClubFeatures|featuresUntil|isEntitledStatus|isCompPlan|openPlan/i;

/** Code lines only: block and line comments are dropped. */
const codeLines = (file: string) =>
  readFileSync(file, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => line.replace(/(^|\s)\/\/.*$/, ''));

describe('mesh and safety features stay free', () => {
  it('never read the club plan or its entitlement', () => {
    const files = MESH_AND_SAFETY.flatMap((dir) => sourceFiles(dir, /\.tsx?$/));
    expect(files.length).toBeGreaterThan(20);
    const offenders = files.flatMap((file) =>
      codeLines(file)
        .filter((line) => PLAN_GATE.test(line))
        .map((line) => `${relative(ROOT, file)}: ${line.trim()}`),
    );
    expect(offenders).toEqual([]);
  });
});
