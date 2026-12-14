// Where the run writes: the docs/redesign folder named on the command line, and the shots named.
import { resolve } from 'node:path';

export const WEB = process.cwd();
export const [FOLDER = 'm2', ONLY_SHOTS] = process.argv.slice(2);
export const OUT = resolve(WEB, '../docs/redesign', FOLDER);
