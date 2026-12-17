# Overcastly

Overcastly is an off-grid hunting app. Phones pair over Bluetooth LE with stock [Meshtastic](https://meshtastic.org) LoRa radios to share a live map, texts and check-ins where there is no cell service. Every field feature works offline, and everything over the mesh is free. Hunters and parties of up to 3 use it free with no account; hunting clubs pay a subscription for the cloud and admin layer.

The product was called Hunt Club Mesh until 2026-12-11. The display name lives in one place (`APP_NAME` in [`packages/shared/src/app.ts`](packages/shared/src/app.ts)); the repo name, the bundle ID `com.overcastly.huntclub`, the `@huntclub/*` package names and the AWS resource names keep the old naming on purpose.

## Docs

Read these rather than this README for the rules and the plan:

- [`docs/SPEC.md`](docs/SPEC.md): the product spec, the source of truth.
- [`docs/STATUS.md`](docs/STATUS.md): what is done, in progress and decided.
- [`docs/QUALITY_BAR.md`](docs/QUALITY_BAR.md): the code quality bar every PR meets.
- [`docs/JOBS.md`](docs/JOBS.md): the user jobs, their click budgets and the tests that prove them.
- [`docs/AGENTS.md`](docs/AGENTS.md) and [`CLAUDE.md`](CLAUDE.md): rules for agents working in this repo.

## Architecture

```text
 Meshtastic radio ──LoRa── Meshtastic radio ──LoRa── ...      (stock firmware, no internet)
        │ BLE
        ▼
 app/ (Expo, iOS + Android) ── SQLite on the phone ── packages/core + packages/mesh
        │ HTTPS, club members only (Cognito sign-in)
        ▼
 Club API Lambda (Function URL) ──► one shared DynamoDB table ◄── Stripe webhook Lambda
        ▲                                     ▲
 web/ club admin (S3 + CloudFront)     site-forms Lambda ◄── site/ public site (S3 + CloudFront)
```

- **Mesh to app.** The app talks to a paired radio over BLE. `packages/mesh` encodes and decodes the Meshtastic protocol (wire-compatible with stock firmware) and `packages/core` holds the hunting logic on top (positions, chat, check-ins, Ask for a Hand). The phone keeps its state in local SQLite, so the map, chat and check-ins work with no internet.
- **App to cloud (clubs only).** Free users have no account and never call the backend. A club member signs in with Cognito; the app then calls the club API to sync the club's stands, zones, members, harvests, map packs and a signed entitlement.
- **Club admin and public site.** `web/` is the club admin (served under `/app/`) and `site/` the static marketing site; both are built and served from S3 behind CloudFront by `infra/`. The site's forms post to the site-forms Lambda.
- **Lambdas.** Handlers live in `packages/api`; `infra/lambda/*` are thin entry points (club API, Stripe webhook, site forms, map-pack builder, TileJSON mirror). All run behind Lambda Function URLs or on events; there is no always-on compute.
- **Data.** Every club is items in one on-demand DynamoDB table shared by all clubs (no per-club infrastructure). The table and Cognito pool belong to a separate data stack; CDK only references them (see [`infra/README.md`](infra/README.md#what-cdk-does-not-own)). Permissions are enforced in [`packages/club-data`](packages/club-data/README.md)'s authz.

## Workspaces

npm workspaces, listed in the root `package.json`:

| Workspace                                             | Package               | Purpose                                                                                   |
| ----------------------------------------------------- | --------------------- | ----------------------------------------------------------------------------------------- |
| [`app/`](app/README.md)                               | `@huntclub/app`       | The Expo (React Native) phone app for iOS and Android.                                    |
| [`packages/api/`](packages/api/README.md)             | `@huntclub/api`       | Lambda handlers: club API, Stripe webhook, site forms, map-pack builder, TileJSON mirror. |
| [`packages/club-data/`](packages/club-data/README.md) | `@huntclub/club-data` | The shared DynamoDB table's layout, the repository over it and the authz rules.           |
| [`packages/core/`](packages/core/README.md)           | `@huntclub/core`      | Pure hunting domain logic on top of the mesh codec.                                       |
| [`packages/design/`](packages/design/README.md)       | `@huntclub/design`    | Design tokens (colours, type, sizes), generated web CSS and the Archivo web font.         |
| [`packages/mesh/`](packages/mesh/README.md)           | `@huntclub/mesh`      | Pure TypeScript Meshtastic client and the app-port codec.                                 |
| [`packages/pmtiles/`](packages/pmtiles/README.md)     | `@huntclub/pmtiles`   | Minimal PMTiles v3 writer and reader for club map packs.                                  |
| [`packages/shared/`](packages/shared/README.md)       | `@huntclub/shared`    | Domain types, constants and zod schemas shared by every workspace.                        |
| [`packages/ui/`](packages/ui/README.md)               | `@huntclub/ui`        | The shadcn/ui web kit for the club admin and the public site.                             |
| [`infra/`](infra/README.md)                           | `@huntclub/infra`     | AWS CDK stacks: web hosting, Lambdas, tile host.                                          |
| [`web/`](web/README.md)                               | `@huntclub/web`       | The club admin web page (Vite + React).                                                   |
| [`site/`](site/README.md)                             | `@huntclub/site`      | The public marketing site, prerendered static HTML.                                       |
| [`e2e/`](e2e/README.md)                               | `@huntclub/e2e`       | Playwright job tests for the web admin and the site.                                      |

Imports flow one way: `packages/*` never import from `app`, `web`, `site` or `infra`, and those never import each other ([`docs/QUALITY_BAR.md`](docs/QUALITY_BAR.md) section 4).

## Getting started

Requires Node.js (version in [`.nvmrc`](.nvmrc)) and npm.

```sh
nvm use
npm ci
```

`npm ci` also points git at the repo's hooks (`.githooks/`).

Root scripts, each run across every workspace that defines it:

```sh
npm run typecheck       # tsc, strict
npm run lint            # ESLint in each workspace, then prettier --check .
npm run format          # prettier --write .
npm test                # Jest or Vitest per workspace
npm run test:coverage   # the same with coverage and floors (docs/QUALITY_BAR.md section 13)
npm run knip            # unused files, exports and dependencies, undeclared imports (knip.jsonc)
npm run synth           # build web and site, then cdk synth (infra)
npm run test:e2e        # build web (kit mode) and site, then the Playwright job tests
npm run smoke           # smoke-check the deployed dev environment (infra)
```

The DynamoDB Local suites run per workspace and need a local DynamoDB (see [`packages/club-data/README.md`](packages/club-data/README.md#tests)):

```sh
npm run test:db -w @huntclub/club-data -w @huntclub/api
```

Their coverage floors are the unit and DynamoDB Local runs merged (docs/QUALITY_BAR.md section 13):

```sh
npm test -w @huntclub/club-data -w @huntclub/api -- --coverage
npm run test:db -w @huntclub/club-data -w @huntclub/api -- --coverage
node scripts/test-coverage/check-merged.cjs
```

### Run the app

The app uses native modules, so it runs in a [development build](https://docs.expo.dev/develop/development-builds/introduction/), not Expo Go. See [`app/README.md`](app/README.md).

### Run the web admin or site

```sh
npm run dev -w @huntclub/web     # club admin dev server
npm run build -w @huntclub/site  # prerender the site to site/dist
```

## CI and deploys

CI (`.github/workflows/ci.yml`) runs on pull requests and pushes to `main`: a production dependency audit, typecheck, lint, knip, tests with coverage and CDK synth across all workspaces, a gitleaks secret scan, an Android build, the DynamoDB Local suites and the Playwright job tests. iOS native builds need macOS, so they run on [EAS Build](https://docs.expo.dev/build/introduction/) with the profiles in `app/eas.json`.

Dev deploys from `main` through GitHub Actions with OIDC (no stored AWS keys); agents never deploy. See [`infra/README.md`](infra/README.md#deploying-dev).
