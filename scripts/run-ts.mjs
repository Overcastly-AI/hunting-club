// The repo's TypeScript runner: `node <repo>/scripts/run-ts.mjs <entry.ts> [args...]`,
// run from the package directory (entry and output are relative to it). esbuild
// compiles the entry, including the @huntclub/* workspace sources, into one file in
// .run-ts/; aws-cdk-lib, constructs and native modules stay external. Used by infra (cdk.json, smoke),
// club-data (seed:dev) and design (icons). No ts-node/tsx dependency needed.
// `--bundle-only` (before the entry) only compiles it: app's jest checks that the entries the
// workflows run still bundle for plain node (app/scripts/__tests__/runTsEntries.test.ts).
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { basename, join } from 'node:path';

const root = process.cwd();
const bundleOnly = process.argv[2] === '--bundle-only';
const [entry, ...args] = process.argv.slice(bundleOnly ? 3 : 2);
if (!entry) {
  console.error('usage: node scripts/run-ts.mjs [--bundle-only] <entry.ts> [args...]');
  process.exit(2);
}
const outfile = join(root, '.run-ts', `${basename(entry, '.ts')}.cjs`);

await build({
  entryPoints: [join(root, entry)],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  // Large or native packages are loaded from node_modules, not bundled.
  external: ['aws-cdk-lib', 'constructs', 'esbuild', '@resvg/resvg-js'],
  // Vite's `?url` asset imports (the web's bundled basemap thumbnails) reach node scripts that
  // walk the web's pages (web/scripts/shoot.ts): there they are just their path.
  plugins: [
    {
      name: 'vite-url-imports',
      setup(b) {
        b.onResolve({ filter: /\?url$/ }, (args) => ({ path: args.path, namespace: 'url-import' }));
        b.onLoad({ filter: /.*/, namespace: 'url-import' }, (args) => ({
          contents: `export default ${JSON.stringify(args.path)};`,
          loader: 'js',
        }));
      },
    },
  ],
  logLevel: 'warning',
});
if (bundleOnly) process.exit(0);

const result = spawnSync(process.execPath, [outfile, ...args], { stdio: 'inherit', cwd: root });
process.exit(result.status ?? 1);
