# Infra (AWS CDK)

Code only. Agents never deploy. Dev is deployed by the owner from GitHub Actions (below); nothing here holds AWS credentials.

| Path                            | What                                                                                                                                                                                                                                                                                                                               |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config/types.ts`               | `EnvConfig`, the project name, and secret parameter names (`/hunt-club-mesh/<env>/<name>`, SSM SecureString)                                                                                                                                                                                                                       |
| `config/dev.ts`                 | The dev environment's real values (account, region, domain, zone, certificate). The only place they appear                                                                                                                                                                                                                         |
| `src/stacks/web-stack.ts`       | Private S3 bucket + CloudFront (origin access control, HTTPS only, existing ACM cert) at the env domain, Route 53 A/AAAA aliases, and `/.well-known` universal-link files once the app IDs are known                                                                                                                               |
| `src/stacks/api-stack.ts`       | Stripe webhook Lambda behind a Function URL (verifies Stripe's signature, then updates the club's subscription), allowed to read only its own secrets                                                                                                                                                                              |
| `src/stacks/tiles-stack.ts`     | The map tile host `tiles.<domain>` (owner decision D4): one CloudFront distribution mirroring the upstream tiles (`TILE_MIRRORS` in `@huntclub/shared/tileHost`), a tile bucket for our TileJSON copy and our archives (contours, public land), a TileJSON Lambda (hourly and during deploys), and the archive builds' upload role |
| `src/constructs/node-lambda.ts` | The one Lambda definition: Node 24, arm64, esbuild bundle, 14-day log group                                                                                                                                                                                                                                                        |
| `src/well-known.ts`             | `apple-app-site-association` and `assetlinks.json`, built from `APP_ID` / `APP_LINK_PATHS` in `@huntclub/shared`                                                                                                                                                                                                                   |
| `lambda/*/index.ts`             | Lambda handlers                                                                                                                                                                                                                                                                                                                    |
| `test/guards.ts`                | Cost guard: fails on always-on resources (EC2, NAT, load balancers, RDS, ECS, ElastiCache, OpenSearch, provisioned concurrency…), log groups without retention, and any Secrets Manager resource or permission                                                                                                                     |

## What CDK does not own

The club DynamoDB table (`hunt-club-mesh-dev`) and the Cognito user pool and clients were built by the owner's operator as the CloudFormation stack `HuntClubMeshDataDev` (Retain policies). CDK only **references** them by the identifiers in `config/dev.ts`; the ownership guard test fails if any stack defines a table, user pool or client. Key names come from `@huntclub/club-data` and must match the live table (`PK`/`SK`, `GSI1` = `GSI1PK`/`GSI1SK`, TTL `expiresAt`).

## Commands

```sh
npm run synth -w @huntclub/infra   # cdk synth; needs no AWS credentials (account/region come from config)
npm test -w @huntclub/infra        # assertions + cost guard
```

Select an environment with `-c env=<name>` (default `dev`).

## Before the first deploy

- Bootstrap the account once: `cdk bootstrap aws://054825383623/us-east-1`.
- Stripe secrets are SSM Parameter Store SecureString parameters (standard tier, default `aws/ssm` key; values never in the repo). Dev is set up in Stripe test mode: `/hunt-club-mesh/dev/stripe-api-key` and `/hunt-club-mesh/dev/stripe-webhook-secret` (both version 1), a thin-event destination `ed_test_61VskyCDYTGqt36U616TW1LTMvSQB7bvmBRFLjGXwFfE` pointing at `StripeWebhookUrl`, and the test Price ids in `config/dev.ts` (`stripe.prices`).
- Universal links: the Apple Team ID (`APPLE_TEAM_ID` in `@huntclub/shared/app`) is set, so dev publishes `apple-app-site-association`. Android: add the signing SHA-256 fingerprints to `config/dev.ts`; until then no `assetlinks.json` is published.

## Deploying dev

`.github/workflows/deploy-dev.yml` deploys `HuntClub-dev-Web`, `HuntClub-dev-Api` and `HuntClub-dev-Tiles` automatically on every push to `main` that touches deployable code (`infra/`, `web/`, `packages/`, `scripts/`, the lockfile; `app/` and `docs/` changes don't deploy), then runs the smoke check. It can also be run by hand: **Actions → Deploy dev → Run workflow**, from `main` only. Deploys never overlap; merges during a deploy queue up:

1. `npm ci`, then root `npm run synth` (builds `web/dist`, synthesizes `infra/cdk.out`).
2. AWS credentials through GitHub OIDC (`aws-actions/configure-aws-credentials`, pinned to a commit). No AWS keys or secrets are stored in GitHub.
3. `cdk deploy HuntClub-dev-Web HuntClub-dev-Api HuntClub-dev-Tiles --app cdk.out --require-approval never` (exactly the synthesized assembly).
4. Stack outputs (`ClubApiUrl`, `StripeWebhookUrl`) printed to the run's job summary.
5. Optionally (on by default) the smoke check below, as a second job.

### Smoke check

`npm run smoke -- dev` (or **Actions → Smoke dev**) makes read-only requests to the deployed environment and exits non-zero if any check fails. URLs come from `CLOUD_ENVIRONMENTS` and the env config. It checks:

- The site serves `index.html` with a title, meta description, the `colors.surface` theme color and a favicon that loads.
- Every `WEB_PAGE_PATHS` path, and a path no page uses, gets the same page (the SPA fallback; the app shows Page not found).
- Missing files (`/assets/…`, `/favicon.ico`) are a real 404, not 403.
- `/robots.txt` matches `robotsTxt` (dev: `Disallow: /`).
- Each `/.well-known` file matches what `wellKnownFiles` publishes, or is absent when it isn't published yet.
- The club API answers `401 not_authenticated` without a token.
- CORS preflight is allowed from the web origin and refused from any other origin.
- The Stripe webhook refuses an unsigned POST with a 4xx.

No writes, no sign-ups, no email, no credentials.

One-time setup by the owner (GitHub repo settings):

- **Environment** `dev` (Settings → Environments → New environment). Optionally add required reviewers and limit deployment branches to `main`.
- **Variable** `AWS_DEPLOY_ROLE_ARN` = the ARN of the IAM role `hunt-club-mesh-github-deploy-dev` (Settings → Secrets and variables → Actions → Variables; a repository or `dev` environment variable). It is not a secret.

The role (created outside this repo by the owner's operator) trusts the GitHub OIDC provider for this repo's `dev` environment only (this org uses an ID-based subject: `repo:Overcastly-AI@282247350/hunting-club@1472690296:environment:dev`), and may only assume the CDK bootstrap roles (`cdk-hnb659fds-*`). After a first deploy, copy `ClubApiUrl` from the summary into `CLOUD_ENVIRONMENTS.dev.clubApiUrl` in `@huntclub/shared/cloud`.

## Tile host (`HuntClub-dev-Tiles`)

`https://tiles.huntclub-dev.jaycobjones.com` serves every map tile the style catalog reads, free users included (owner decision D4, tiles only): the web reads everything through it (its CSP lists this host alone), the app reads the contours from it and its other tiles upstream (`tileHost: null`: its saved offline areas are keyed by the upstream URLs). Each upstream is a CloudFront behaviour at the upstream's own path, so the host only swaps the origin (`viaTileHost`) and nothing runs at the edge:

| Path                                         | Upstream                                                                                                                                                                    | Edge cache         |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `/arcgis/rest/services/USGSImageryOnly/*`    | USGS aerial, `basemap.nationalmap.gov`                                                                                                                                      | 30 days            |
| `/elevation-tiles-prod/terrarium/*`          | AWS Terrain Tiles, `s3.amazonaws.com`                                                                                                                                       | 1 year             |
| `/planet/*`, `/fonts/*`                      | OpenFreeMap vectors (dated builds) and glyphs                                                                                                                               | 1 year, 30 days    |
| `/planet`                                    | Our copy of OpenFreeMap's TileJSON (tile bucket), written during each deploy that changes the `TileJsonMirror` Lambda and every hour after, so its tiles name the tile host | 1 hour             |
| `/contours/<version>/contours.pmtiles`       | Our pre-built contours (tile bucket), range reads                                                                                                                           | 1 year (versioned) |
| `/public-land/<version>/public-land.pmtiles` | Our pre-built PAD-US public land (tile bucket), range reads                                                                                                                 | 1 year (versioned) |

The first deploy creates the certificate (DNS-validated in the dev zone, a few minutes) and the TileJSON copy is written before the deploy finishes (a `Custom::TileJsonCopy` resource the same Lambda answers; a failed copy fails the deploy). The dev smoke check fetches `/planet` after every deploy.

**Expected cost: $0 a month at dev and early-club scale.** CloudFront's always-free tier covers 1 TB out and 10 million requests a month; a hunter's map session is roughly 200 tiles and 10 MB, so that is about 50,000 sessions a month. Past it: about $0.085 per GB and $0.01 per 10,000 requests (North America and Europe edges only). Fetches from the upstreams and from S3 into CloudFront are free; the TileJSON Lambda runs 720 times a month (free tier); the certificate and alias records are free; the contours cost S3 storage only (the Alabama build is under 1 GB, about $0.02 a month). The host is open to anyone (free users have no account), limited to these paths; the $5 budget alarm is the backstop against abuse.

## Contours

The contour lines are pre-built, not drawn on the device: AWS Terrain Tiles (Terrarium) elevation at tile zoom 14 (about 8 m a pixel in Alabama), `gdal_contour` every 20 ft, then `tippecanoe` into one vector PMTiles archive (layer `contour`, `ele_ft` in whole feet; 200 ft lines from tile zoom 10, 40 ft from 12, every 20 ft at 14, which the map overzooms). Constants: `CONTOURS` in `@huntclub/shared/contours`; plan: `src/contours/plan.ts`; commands: `bin/contours.ts`. GDAL and tippecanoe come from Ubuntu's apt and run only on a GitHub Actions runner or a workstation.

- **Run a build:** Actions → Contours → Run workflow (from `main`), with the regions, the number of parallel shards and a **new** version. Each shard builds its cells and stages its archive under `contours/<version>/shards/`; the join job merges them (`tile-join`), checks the archive (`contours.ts verify`) and uploads `contours/<version>/contours.pmtiles` with the `hunt-club-mesh-tiles-upload-dev` role (GitHub OIDC, dev environment, only under `contours/` and `public-land/`). Then set `CONTOURS.version` to that version in a pull request: the style and the map-pack builder read the archive the constant names, so nothing points at a build before it is up.
- **Extend it:** add a region (bounds and states) to `TILE_REGIONS` (`src/tileBuild/regions.ts`, shared with public land) and run a new version with it in the list. Regions are cut into a fixed 0.5° grid, so overlapping regions never draw a line twice.
- **Locally:** `apt-get install gdal-bin tippecanoe`, then from `infra/` `npm run contours -- build --regions alabama --cells -172_66 --work /tmp/c --out /tmp/cheaha.pmtiles` (one cell: Cheaha) and `npm run contours -- verify --file /tmp/cheaha.pmtiles`. Pull requests that touch the build run exactly this.
- **Club packs:** the map-pack builder cuts the property out of the hosted archive with our own PMTiles reader and writer (`extractArchive`, no extra tool) and stores it beside the pack as `packs/<clubId>/<packId>.contours.pmtiles` (`hostedArchivePackKey`); the pack records `contoursBytes`. A property outside the hosted regions gets a pack without contours.

**Disk.** Each cell's lines are tiled on their own and deleted before the next cell (a steep cell's lines are about 400 MB as GeoJSON), so a shard needs only one cell's lines plus the cells' archives: well inside a runner's free disk at any shard size.

**Cost.** Runner minutes only, and the S3 storage. A cell (0.5°, about 640 elevation tiles) took 12 to 80 s, 35 s on average, over 38 Alabama cells (measured 2026-12-06), and makes 1 to 10 MB (Cheaha, the steepest, is 9.7 MB). Alabama with the dev clubs is 92 cells: about an hour of runner time, some 15 minutes in 4 parallel shards (well inside the 2,000 free minutes a month), and well under 1 GB in S3 (about $0.02 a month). **A national (lower 48) build** is about 6,100 cells: some 60 to 120 runner-hours (a 2-core runner is slower than the measuring machine), run as 40 shards so each stays inside the 6-hour job limit, about $30 to $60 of Actions minutes past the free 2,000 on a private repo ($0 on a public one; reading the Terrain Tiles is free), and an archive of roughly 15 to 30 GB, about $0.35 to $0.70 a month in S3. Rebuild only when the elevation changes (rarely).

## Public land

Public land is USGS PAD-US as our own vector tiles, not the live ArcGIS export (which failed CORS in Chromium): the official PAD-US 4.1 state downloads (USGS Gap Analysis Project, public domain, https://doi.org/10.5066/P96WBCHS; one zip per state from ScienceBase item `6759abcfd34edfeb8710a004`, read in place with GDAL's `/vsizip/`), the Fee layer only, `ogr2ogr` to degrees keeping only the legend's fields (`Mang_Type`, `Mang_Name`, `Pub_Access`, `Des_Tp`, `Unit_Nm`), then `tippecanoe` into one vector PMTiles archive (layer `public_land`, tile zooms 6 to 13, which the map overzooms). Constants: `PUBLIC_LAND` in `@huntclub/shared/publicLand`; plan: `src/publicLand/plan.ts`; commands: `bin/public-land.ts`. The regions are the contours' (`TILE_REGIONS`).

- **Run a build:** Actions → Public land → Run workflow (from `main`), with the regions and a **new** version. One job downloads each state's zip, builds, checks (`public-land.ts verify`) and uploads `public-land/<version>/public-land.pmtiles` with the `hunt-club-mesh-tiles-upload-dev` role. Then set `PUBLIC_LAND.version` to that version in a pull request.
- **Locally:** from `infra/`, `npm run public-land -- build --regions alabama --within -86.0,33.3,-85.6,33.7 --work /tmp/pl --out /tmp/cheaha-pl.pmtiles` (Cheaha's corner) and `npm run public-land -- verify --file /tmp/cheaha-pl.pmtiles`. Pull requests that touch the build run exactly this.
- **Club packs:** cut into each pack beside it as `packs/<clubId>/<packId>.public-land.pmtiles` (`extractArchive`, `hostedArchivePackKey`); the pack records `publicLandBytes`.

**Cost.** Alabama with the dev clubs (2026-12-06): a 175 MB and a 205 MB download, under a minute of runner time, and a 4.5 MB archive (pennies a year in S3). **A national (lower 48) build** reads the 48 state zips (about 9 GB, or the 1.5 GB national geodatabase), some 20 to 40 runner-minutes in one job, and an archive estimated at 300 to 600 MB (not measured). PAD-US is republished about once a year: rebuild then.

## Dev test club

A "UAT Test Club" for UI work in dev, seeded by the AWS operator from **CloudShell** (dev
account, `us-east-1`; CloudShell's credentials are used). It makes the given Cognito user
the admin, gives the club features for 90 days from the run, and adds a property line, one
area and three stands. It is idempotent: running it again refreshes the entitlement and
the property line and adds only what is missing. It refuses any environment but dev.

```sh
git clone https://github.com/Overcastly-AI/hunting-club.git && cd hunting-club
npm ci
npm run seed:dev -w @huntclub/club-data -- \
  --env dev --table hunt-club-mesh-dev \
  --admin-sub <the user's Cognito sub> --email <the user's email>
```

The user's `sub` is on their Cognito user page (user pool `us-east-1_0W2YbjVht` → Users).
The email only sets the admin's display name and initials; nothing else is stored. The
table is `clubTableName` in `config/dev.ts`. The seed lives in
`packages/club-data/src/seed/` and uses the club-data repository functions.
