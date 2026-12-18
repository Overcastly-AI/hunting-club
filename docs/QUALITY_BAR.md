# Hunt Club Mesh — Code Quality Bar
Owner: Hunt Club Mesh Code Quality (code quality director). Version 1, 2026-12-11.
Applies to every workspace: app/ (Expo RN), web/ (admin), site/ (public), packages/*, infra/ (CDK + Lambda), CI.
Sources: Google TypeScript Style Guide (google.github.io/styleguide/tsguide.html), Airbnb JavaScript + React/JSX style guides (github.com/airbnb/javascript), Clean Code (R. Martin), Refactoring 2nd ed. (M. Fowler), TypeScript Handbook / tsconfig "strict" reference, typescript-eslint shared configs (typescript-eslint.io/users/configs), React docs (Rules of Hooks, "You might not need an effect"), Expo docs (src/ directory, Expo Router, app folder structure), bulletproof-react (feature-based structure, unidirectional imports), well-run OSS TS monorepos (expo/expo, vercel/next.js, Bluesky social-app).

A PR that breaks a MUST rule is not done. SHOULD rules need a one-line reason in the PR when broken.

## 1. DRY — one source of truth (MUST)
- Every constant, type, schema, message, validation rule and piece of logic lives in exactly one place (see CLAUDE.md "DRY").
- Code needed by two workspaces goes in packages/: domain types, schemas, constants -> packages/shared; protocol -> packages/mesh; business rules -> packages/core; tokens -> packages/design; web components -> packages/ui.
- Repeated React logic becomes a hook; repeated markup becomes a component; repeated test setup becomes a shared fixture/fake.
- One fake per interface (e.g. one in-memory ClubApiClient) in a *testing* entry point, reused by app and web tests.
- Measured by jscpd (min 6 lines / 50 tokens): production duplication must stay < 1% and no clone > 10 lines.

## 2. Readability (MUST)
- Names say what a thing is or does (no abbreviations beyond common ones: id, url, api). Booleans read as questions (isX, hasX, canX).
- Functions do one thing at one level of abstraction; obvious control flow (early returns, no deep nesting > 3).
- Comments explain WHY (constraints, decisions, platform quirks), not what the next line does. Every eslint-disable has a reason after "--".
- Prettier formats everything (printWidth 100, single quotes, trailing commas). No hand formatting debates.

## 3. Size limits (MUST for new code, ratchet for old)
- Files: <= 300 lines of production code (tests <= 500). Over that, split by responsibility.
- Parameters: <= 5 per function; past that, one typed options object (`{ stands, zones, view, size }`). ESLint `max-params` (warn, 5) under the same warning budgets.
- Functions/components: <= 50 lines. A React component that needs > ~5 useState or > ~3 useEffect gets a custom hook or reducer.
- Exceptions need a reason: declarative tables (route maps, style specs), generated files, CDK stack constructors may reach ~120 lines.
- Enforced with ESLint max-lines / max-lines-per-function as warnings, with a ratchet: the count may only go down. Every workspace has a warning budget: its `npm run lint` fails past it (`--max-warnings` in its package.json), and CI's Lint step (`npm run lint` at the root) runs every workspace's. Lower a workspace's budget whenever its count drops.
- The root `scripts/` folder (outside every workspace) has a budget too: `npm run lint:scripts` in the root package.json, run by the root `npm run lint`.
- Split by composition, not inheritance: never meet a size limit by layering a class into an inheritance chain (A extends B extends C, sharing `protected` state). Extract collaborators the class owns, each with private state and a small interface injected through its constructor. Use inheritance only for a real "is-a" (an Emitter, a CDK Construct or Stack).

## 4. Structure and module boundaries (MUST)
- Feature folders (app/src/<feature>/, web/src/<feature>/) holding screen, components/, hooks, pure logic and __tests__.
- Imports flow one way: packages/* never import from app/web/site/infra; app/web/site never import each other; infra/lambda handlers are thin adapters over packages/api.
- Test-only code (fakes, fixtures) lives in testing/ or test-utils/ and is never imported by production code.
- Each package exposes a public entry (index.ts / package.json exports); no deep imports into another package's src.

## 5. TypeScript (MUST)
- strict, noUncheckedIndexedAccess, noFallthroughCasesInSwitch on every tsconfig (already true; keep it).
- No `any` (use unknown + narrowing); no `as T` on untrusted data; non-null `!` only where a type can't express a proven invariant.
- No @ts-ignore; @ts-expect-error only with a reason.
- Types for data crossing a boundary come from one zod schema (z.infer), never hand-duplicated.

## 6. Validation, errors, logging (MUST)
- Validate every external input once at the boundary (HTTP body/params, BLE/mesh packets, deep links, env vars, files) with zod; everything after the boundary is typed.
- Errors are typed (ApiError codes), never swallowed; empty catch only with a why-comment. User-facing errors are friendly, logs are specific.
- Backend logs are structured JSON through one logger with level + event name; never log secrets, tokens, channel keys or message bodies.
- Async: no floating promises; no promise-returning handlers where void is expected.

## 7. React / React Native (MUST)
- Rules of Hooks and exhaustive-deps clean; a disable needs a why-comment.
- Derive, don't sync: no effect that only copies props to state. Memoize only where measured or for referential stability.
- Lists: FlatList/FlashList with stable keys on RN; no index keys for mutable lists.
- Screens are thin: data/state in hooks or providers, layout in components.

## 8. Tests (MUST on critical paths)
- Every bug fix ships with a test that failed before. Refactors keep tests green and do not change behavior.
- Critical paths (auth, billing/Stripe webhook, entitlements, club-data authz, mesh codec, check-in/overdue safety, sync) have >= 80% line coverage including DynamoDB Local tests; overall floors per package never go down.
- Before a risky refactor, add characterization tests first.

## 9. Tooling enforced in CI (MUST)
- One root ESLint flat config: typescript-eslint recommended-type-checked, react-hooks (app, web, site, ui), eslint-config-prettier, no-explicit-any=error, no-floating-promises=error, no-console (allowed in bin/ and scripts/), max-lines/max-lines-per-function=warn.
- CI runs: typecheck, eslint (all workspaces), prettier --check, tests with coverage + floors, knip (unused files/exports/deps), npm audit (high+critical fail on prod deps), CDK synth. Dependabot or Renovate keeps deps current.

## 10. Security hygiene (MUST)
- No secrets in the repo (keys live in SSM SecureString; only parameter NAMES in code). Secret scanning in CI (gitleaks or GitHub).
- Least-privilege IAM in CDK; pinned GitHub Action SHAs; workflow permissions read-only by default.

## 11. Dependencies (SHOULD)
- Every import is declared in its own workspace package.json; no unused deps; one version of shared dev types (@types/node matches engines).
- No new dependency without a reason in the PR (and SPEC.md per CLAUDE.md).
- Dependencies note (2026-12-12):
  - Checked by knip (`npm run knip`, root `knip.jsonc`, every workspace) in the CI checks job: unlisted imports, unused dependencies, unused files and exports fail the build. Every ignore in `knip.jsonc` carries its reason; add one only with a reason.
  - A dependency goes where it is imported: `dependencies` for code that ships, `devDependencies` for tests, scripts, build tools and type-only imports. A transitive package is never imported without declaring it.
  - Lambdas: the Node runtime provides the AWS SDK v3 and infra's bundler marks `@aws-sdk/*` external, so the API declares only the clients it imports (for types, tests and local runs) and they are never bundled.
  - `@types/node` is `^22` in every workspace that uses Node APIs (engines `>=22`), one hoisted copy.
  - Dependabot (`.github/dependabot.yml`): npm (every workspace, one root lockfile) and GitHub Actions, weekly; minor and patch updates come grouped, majors one PR each. Expo, React Native and React move only with an Expo SDK upgrade (`npx expo install --fix`).
  - Lockfile: regenerate with the repo's npm (`npm install`), keep the `@unrs/resolver-binding-*` entries, and check `npm ci` from clean.

## 12. Docs (SHOULD)
- README: what it is, workspace map (all workspaces), install, run, test, deploy. Each package has a short README (purpose, public API).
- Architecture decisions recorded in docs/ (ADR style: context, decision, consequences). docs/QUALITY_BAR.md = this file.

## 13. Coverage (MUST)
- Run: `npm run test:coverage` (every workspace; CI's "Typecheck, lint, test" job runs it). One workspace: `npm test -w @huntclub/api -- --coverage`. Each prints a summary and writes `<workspace>/coverage/coverage-summary.json`. Plain `npm test` collects nothing.
- Setup: one shared module, `scripts/test-coverage/coverage.cjs` (Jest's built-in coverage; Vitest's v8 provider, `@vitest/coverage-v8`), used by every workspace's test config. Floors: `scripts/test-coverage/floors.json`.
- What counts: every source file in the workspace, tested or not. Left out only: generated code and build output (`node_modules`, `dist`, `dist-kit`, `coverage`, `coverage-db`, `cdk.out`, `.run-ts`, `.expo`, native `ios`/`android`, `*.generated.ts`, `*.d.ts`) and tests with their helpers (`__tests__`, `__integration__`, `*.test.*`, `infra/test`, `testing/`, `testing.ts`, `test-utils/`, `memoryClub/` (the shared in-memory club fake: tests and the dev-only demo, never in a production build), `jest.*`, `vitest.config.ts`), and build tools in their own workspace (`BUILD_TOOLS`: `site` `scripts/` and `src/prerender.tsx`; `infra` `bin/` and `src/tileBuild/cli.ts`), so the figures measure product code. Keep this list, `EXCLUDE` and `BUILD_TOOLS` in step.
- Floors: lines, branches, functions and statements per workspace, whole percents rounded down. Critical files (section 8) also have their own floors under `files`, and still count toward their workspace's: `packages/api` `src/billing.ts`, `src/routes/billing.ts`, `src/stripeWebhook.ts`; `packages/club-data` `src/authz.ts` and every `src/repository/*.ts`; `app` the radio link, Check In, overdue and Ask for a Hand files (`src/radio`, `src/checkin`, `src/safety`).
- Floors only go up. After raising coverage, run `node scripts/test-coverage/ratchet.cjs` (it raises floors to the new numbers, never lowers them) and commit floors.json. Never lower a floor, skip a test or exclude a file to get under one. A new critical file starts at 0 under `files`, gets ratcheted, and must reach 80% lines and branches.
- The DynamoDB Local suites count: `packages/api` and `packages/club-data` (`DB_SUITE_WORKSPACES` in coverage.cjs) are gated on their unit run (`coverage/`) and their `test:db -- --coverage` run (`coverage-db/`) merged from the two `coverage-final.json` files by `istanbul-lib-coverage` (the library Jest's reporters use; `scripts/test-coverage/summary.cjs`, tested by `npm run test:scripts`, which `npm test` and `npm run test:coverage` also run). Their unit run alone has no threshold; `node scripts/test-coverage/check-merged.cjs` checks their floors, in CI's "Club data (DynamoDB Local)" job after both runs. Run both suites with coverage before the ratchet, or their floors are kept.
