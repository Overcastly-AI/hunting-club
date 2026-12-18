// The one ESLint config for every workspace (docs/QUALITY_BAR.md section 9). Each workspace's
// `npm run lint` runs `eslint .`, which finds this file from the workspace's folder.
const { defineConfig, globalIgnores } = require('eslint/config');
const tseslint = require('typescript-eslint');
const reactHooks = require('eslint-plugin-react-hooks');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier');
const { bannedIconImports } = require('./scripts/lint/bannedIcons.cjs');

const EXT = '{ts,tsx,mts,cts,js,jsx,mjs,cjs}';
const CODE = `*.${EXT}`;
const TS_FILES = ['**/*.{ts,tsx,mts,cts}'];
const JS_FILES = ['**/*.{js,jsx,mjs,cjs}'];
const REACT_WORKSPACES = ['app/**', 'web/**', 'site/**', 'packages/ui/**'];

// Files outside a workspace's tsconfig.json, typed by the tsconfig that holds them.
const EXTRA_PROJECTS = [
  {
    files: [
      'packages/mesh/src/node.ts',
      'packages/mesh/src/node/**',
      'packages/mesh/src/__integration__/**',
    ],
    project: 'packages/mesh/tsconfig.node.json',
  },
  { files: ['packages/design/scripts/**'], project: 'packages/design/tsconfig.scripts.json' },
  // The site's local server, and the listening both local servers share, are typed in the e2e
  // program that runs them.
  { files: ['site/scripts/serveSite.ts', 'scripts/localServer.ts'], project: 'e2e/tsconfig.json' },
];

// @huntclub/shared's React hooks: every public subpath whose module is in its src/react/ folder
// (read from its package.json exports, so a new hook is covered when it is exported).
const SHARED_REACT_SUBPATHS = Object.entries(require('./packages/shared/package.json').exports)
  .filter(([, target]) => target.startsWith('./src/react/'))
  .map(([subpath]) => `@huntclub/shared${subpath.slice(1)}`);
const SHARED_REACT_BANNED =
  'React hooks are for the app and the web; server code never imports them.';

/** Expo's own rules (imports, Expo APIs), for the app only. */
const appExpoConfig = [expoConfig].flat().map((config) => ({
  ...config,
  files: (config.files ?? ['**/*.{js,jsx,ts,tsx,mjs,cjs}']).map((glob) => `app/${glob}`),
}));

module.exports = defineConfig([
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/dist-kit/',
    '**/coverage/',
    '**/coverage-db/',
    '**/cdk.out/',
    'app/.expo/',
    '**/.run-ts/',
    'e2e/test-results/',
    'e2e/playwright-report/',
    'app/ios/',
    'app/android/',
    'app/expo-env.d.ts',
    'infra/test/fixtures/',
    'packages/design/src/dawnSprites.generated.ts',
  ]),
  ...appExpoConfig,
  {
    files: TS_FILES,
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: __dirname },
    },
  },
  ...EXTRA_PROJECTS.map(({ files, project }) => ({
    files,
    languageOptions: {
      parserOptions: { projectService: false, project, tsconfigRootDir: __dirname },
    },
  })),
  {
    files: JS_FILES,
    extends: [tseslint.configs.recommended, tseslint.configs.disableTypeChecked],
    rules: {
      // CommonJS config files (jest, metro, Expo plugins) load with require().
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    files: REACT_WORKSPACES,
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'no-restricted-imports': ['error', bannedIconImports],
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // A leading underscore marks a name kept on purpose: an interface's unused parameter, or a
      // field taken out of a rest spread.
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
      'no-console': 'warn',
      'max-lines': ['warn', 300],
      'max-lines-per-function': ['warn', 50],
      // More than 5 positional parameters become one typed options object. A warning with a
      // ratchet, as the size limits: each workspace's lint budget holds the functions left.
      'max-params': ['warn', 5],
    },
  },
  {
    files: TS_FILES,
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
    },
  },
  {
    // Tests only: mocks, JSON.parse and jest.requireActual are untyped by nature, and fakes
    // answer async interfaces without awaiting. Production code stays strict; floating and
    // misused promises stay errors here too.
    files: [
      `**/__tests__/**/${CODE}`,
      `**/*.test.${EXT}`,
      `**/*.spec.${EXT}`,
      `**/testing/**/${CODE}`,
      `**/test-utils/**/${CODE}`,
      `**/__integration__/**/${CODE}`,
      `infra/test/**/${CODE}`,
      `**/testing.${EXT}`,
      `**/jest.setup.${EXT}`,
    ],
    rules: {
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
  {
    // Command-line tools and local servers: the terminal is their output, so printing is the job.
    // Besides bin/ and scripts/: the dev club seeder, the site's build-time prerender, the e2e
    // job's servers and invite printer, the dev-only screenshot mode (never in a production
    // bundle), and the map chrome coverage table the app tests print for a PR.
    files: [
      `**/bin/**/${CODE}`,
      `**/scripts/**/${CODE}`,
      'packages/club-data/src/seed/cli.ts',
      'site/src/prerender.tsx',
      'e2e/make-invites.ts',
      'e2e/serve-site.ts',
      'e2e/serve-web.ts',
      'app/src/screenshot/mode.tsx',
      'app/src/test-utils/mapChromeRects.ts',
    ],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['app/**'],
    rules: {
      // A transaction's body runs its statements through its `tx`. The database itself waits for
      // that transaction to finish, so using it in the body never returns (src/db/transactions.ts).
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.property.name='withTransactionAsync'] > :function Identifier[name='db']",
          message:
            'Inside a transaction, run statements through its `tx`: `db` waits for this transaction to finish.',
        },
      ],
      // The phone's own alert follows the phone's light or dark setting, not the app's theme (a
      // white box in red light): every question and note goes through confirm/inform
      // (app/src/ui/dialogs.ts), drawn in the theme.
      'no-restricted-properties': [
        'error',
        {
          object: 'Alert',
          property: 'alert',
          message: 'Use confirm or inform from app/src/ui (drawn in the app theme).',
        },
      ],
    },
  },
  {
    // Module boundary (docs/QUALITY_BAR.md section 4): the club API, club data and the Lambdas
    // run in Node with no React, so they never import @huntclub/shared's React hooks.
    files: ['packages/api/**', 'packages/club-data/**', 'infra/lambda/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: SHARED_REACT_SUBPATHS.map((name) => ({
            name,
            message: SHARED_REACT_BANNED,
          })),
          patterns: [
            {
              group: ['**/shared/src/react', '**/shared/src/react/**'],
              message: SHARED_REACT_BANNED,
            },
          ],
        },
      ],
    },
  },
  {
    // Node loads the app's Jest config (Expo's preset gives Node globals to metro.config.js only).
    files: ['app/jest.config.js'],
    languageOptions: { globals: { __dirname: 'readonly' } },
  },
  prettierConfig,
]);
