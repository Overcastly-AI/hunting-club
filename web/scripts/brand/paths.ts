// Where the brand checks read and write, from the web workspace (the run's working directory).
import { join, resolve } from 'node:path';

export const WEB = process.cwd();
export const ROOT = resolve(WEB, '..');
export const OUT = join(ROOT, 'docs', 'redesign', 'brand');
export const ASSETS = join(ROOT, 'app', 'assets');
export const SITE_PUBLIC = join(ROOT, 'site', 'public');
