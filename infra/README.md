# Infra (AWS CDK)

Code only. Agents never deploy. Dev is deployed by the owner from GitHub Actions (below); nothing here holds AWS credentials.

| Path                                  | What                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config/types.ts`                     | `EnvConfig`, the project name, and secret parameter names (`/hunt-club-mesh/<env>/<name>`, SSM SecureString)                                                                                                                                                                                                                       |
| `config/dev.ts`                       | The dev environment's real values (account, region, domain, zone, certificate). The only place they appear                                                                                                                                                                                                                         |
| `src/stacks/web-stack.ts`             | Private S3 bucket + CloudFront (origin access control, HTTPS only, existing ACM cert) at the env domain, Route 53 A/AAAA aliases, and `/.well-known` universal-link files once the app IDs are known                                                                                                                               |
| `src/stacks/api-stack.ts`             | The club API, Stripe webhook and site forms behind public Function URLs (each with a failure alarm to the `Alarms` SNS topic, and reserved concurrency once `lambdaConcurrency` is set in config), the map-pack builder, and the comp-plans Lambda (no URL; hourly EventBridge rule)                                               |
| `src/stacks/tiles-stack.ts`           | The map tile host `tiles.<domain>` (owner decision D4): one CloudFront distribution mirroring the upstream tiles (`TILE_MIRRORS` in `@huntclub/shared/tileHost`), a tile bucket for our TileJSON copy and our archives (contours, public land), a TileJSON Lambda (hourly and during deploys), and the archive builds' upload role |
| `src/constructs/node-lambda.ts`       | The one Lambda definition: Node 24, arm64, esbuild bundle, 14-day log group, optional reserved concurrency                                                                                                                                                                                                                         |
| `src/constructs/access-log-bucket.ts` | Private bucket for a CloudFront distribution's standard access logs, expiring them at the retention ceiling (site and tile host)                                                                                                                                                                                                   |
| `src/retention.ts`                    | Log retention policy: the 90-day ceiling (Privacy Policy), 14-day log groups, access-log expiration                                                                                                                                                                                                                                |
| `src/well-known.ts`                   | `apple-app-site-association` and `assetlinks.json`, built from `APP_ID` / `APP_LINK_PATHS` in `@huntclub/shared`                                                                                                                                                                                                                   |
| `lambda/*/index.ts`                   | Lambda handlers                                                                                                                                                                                                                                                                                                                    |
| `test/guards.ts`                      | Cost guard: fails on always-on resources (EC2, NAT, load balancers, RDS, ECS, ElastiCache, OpenSearch, provisioned concurrency…), log groups without retention or past the 90-day ceiling, and any Secrets Manager resource or permission                                                                                          |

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
- Entitlement signing key: `/hunt-club-mesh/<env>/entitlement-signing-key`, SSM SecureString holding an Ed25519 private key as PKCS#8 PEM (`openssl genpkey -algorithm ed25519`). The club API signs club entitlements with it; its public key (base64url, the JWK `x`) goes in `entitlementKeys` of that environment in `packages/shared/src/cloud.ts`, which phones trust. Until both exist, entitlements go unsigned and club features stay closed on phones.
- Operator allow-list (optional): `/hunt-club-mesh/<env>/operator-subs`, a plain String or StringList (not a secret, but kept out of the repo) of the Cognito `sub`s whose accounts are operators (the product owner; club-data `isOperator`). See [Operator access](#operator-access).
- Product events (optional; product order items 1 to 5): see [Product events](#product-events). Until the key exists, no events are recorded.
- After the first deploy with the subscription lifecycle fields: run the [billing backfill](#billing-backfill) once for the clubs subscribed before it.
- Universal links: the Apple Team ID (`APPLE_TEAM_ID` in `@huntclub/shared/app`) is set, so dev publishes `apple-app-site-association`. Android: add the signing SHA-256 fingerprints to `config/dev.ts`; until then no `assetlinks.json` is published.

## Operator access

An operator (the product owner) sees the web admin's Operator area (the site's contact messages, and later product metrics) and may call the club API's `/operator/*` routes; everyone else gets 403 there and never sees the area. This is not a Cognito group or attribute (the user pool belongs to `HuntClubMeshDataDev` and is not changed): the club API checks the caller's verified `sub` against an allow-list in SSM Parameter Store, which CDK never creates.

```sh
# The account's sub: the "sub" of its Cognito access token, or
#   aws cognito-idp admin-get-user --user-pool-id <pool id> --username <email> --query 'UserAttributes[?Name==`sub`].Value' --output text
aws ssm put-parameter --name /hunt-club-mesh/dev/operator-subs --type StringList \
  --value 00000000-0000-4000-8000-000000000000 --overwrite
# More than one operator: a comma list, e.g. --value <sub-1>,<sub-2>
```

- The club API and the map-pack builder may only `ssm:GetParameter` their plain parameters (`CLUB_DATA_CONFIG` in `config/types.ts`; this one's name comes to them as `OPERATOR_SUBS_PARAM`).
- Each Lambda container reads it at first use and keeps it for 5 minutes (`OPERATOR_LIST_CACHE_MS`), so a change takes up to 5 minutes. Missing or empty: nobody is an operator and nothing errors; a failed read (e.g. access denied) is logged by error name only and also means nobody, until the next read.
- To remove an operator, put the list without their sub (or `aws ssm delete-parameter --name /hunt-club-mesh/dev/operator-subs` for nobody).
- The Operator area's **Site visits** section is the site's first-party visit report (launch order B2): `GET /operator/site-visits?days=30` (1 to 90) on the club API, JSON with each UTC day's views per page and the top linking sites. The counts come from the site's page-view script posting to the site-forms Function URL (`POST /pageview`): no cookies or browser storage, nothing sent or kept with Do Not Track or Sec-GPC, only the path, the linking host and the UTC day kept (`PAGEVIEWS#<day>` counters, TTL 400 days), /join a bare count, 60 views an hour per caller. The site-forms Lambda may only `UpdateItem` those partitions; the club API reads them and is denied writes to them.
- The site's rate limits (forms and page views) never store an IP or a plain hash of one: club-data `rateKey.ts` keys it with HMAC-SHA256 under a random 32-byte salt per UTC day (`RATE_SALT#<day>`, made on first use by a conditional put, TTL two days after the day starts). The site-forms Lambda may only `GetItem` and `PutItem` that partition; the club API is denied every action on it.
- Clubs whose creator is an operator, and clubs on a Stripe test-mode subscription (`livemode` false, kept on the subscription from the webhook), count as internal and are left out of product metrics (`isInternalClub`).

## Product events

Server-side, first-party lifecycle events (club-data `productEvents.ts`, schema `@huntclub/shared/productEvents`) in the shared club table: `EVENTS#<UTC day>` partitions, TTL 400 days. Each carries `ts`, `event`, `clubId`, `userHash` (HMAC-SHA256 of the account's Cognito sub), `internal`, `livemode` where the club has a Stripe subscription, and only its own allow-listed extras: never an email, name, position, key or token. Free users never call the backend, so they have none.

Billing (product order items 3 and 4):

- `checkout_started` (club API, the admin's): when Stripe has made the Checkout Session, with `source`, `interval` and the session's `livemode`. `source` is the web admin link's `?src=` (a site CTA id, `web_admin`, or `app`, which the app's links set), kept only when it is 1 to 40 of `a-z0-9_-`, else `direct` (`checkoutSource` in `@huntclub/shared`; the web and the club API use the same rule). The Checkout Session and its subscription carry `source` and `interval` in their Stripe metadata beside `club_id` and `plan_id`; never an email or a user id.
- The Stripe webhook's events (no account, so no `userHash`; `internal` when the club is listed or the subscription is test mode): `trial_started`, `subscription_activated` (first payment with money taken), `subscription_renewed`, `payment_failed` (each try) and `subscription_canceled` (status canceled, with Stripe's `cancellation_details.reason`). They are written in the same transaction as the subscription and its processed Stripe event id, keyed by the subscription or invoice, so a replayed or second Stripe event about the same action adds nothing. The subscription items also keep `trialStartedAt`, `trialEndsAt`, `firstPaidAt`, `canceledAt` and `cancelReason`; only the webhook writes them. The webhook reads the key and the internal-accounts list like the club API, and may only `PutItem` in `EVENTS#` partitions besides its billing partitions.

Complimentary pilot plans (product order item 9):

- An operator grants a club a complimentary club plan in the web Operator area (**Pilot clubs**), or `POST /operator/comp-plans` `{ clubId, until }` (`until` is the plan's last calendar day, UTC, at most 730 days out). The club API checks the operator list, then invokes the `CompPlans` Lambda synchronously (`COMP_PLANS_FUNCTION`), which checks again and writes the subscription: plan `club_standard`, status `active`, `source: comp`, `paidThrough` the end of that day, no Stripe ids, no charge. Granting again moves the date. A club with a live Stripe plan is refused (409). `GET /operator/comp-plans` lists the open grants.
- The entitlement is signed as for any active plan (`featuresUntil` = `paidThrough` + grace), so club features work offline for the period. An EventBridge rule runs the same Lambda every hour; it ends each grant whose last day has passed (status `canceled`, `canceledAt` = `paidThrough`), from one `SUBSCRIPTION#COMP_PLANS` partition (a Query, never a Scan). The normal lapse follows. Mesh, Ask for a Hand and overdue alerts never depend on it.
- Events (service, no `userHash`, keyed by club and `paidThrough`, so a retry adds nothing): `comp_granted` and `comp_ended`, each with `until`. The subscription item keeps `compGrantedAt` even after the club subscribes through Stripe, so metrics can count comp clubs as active, leave them out of trial-to-paid, paid clubs and MRR, and report pilot clubs and pilot to paid apart.
- The Lambda may only `GetItem`, `Query`, `PutItem`, `DeleteItem` and `ConditionCheckItem` its billing partitions, `GetItem` club items and `PutItem` events. Cost: 720 scheduled runs a month plus a few grants, inside the Lambda free tier.

```sh
# The userHash key (required for any event; at least 32 characters). Never change it lightly:
# a new key makes every account look new to the metrics (old rows can no longer be joined).
aws ssm put-parameter --name /hunt-club-mesh/dev/event-user-key --type SecureString \
  --value "$(openssl rand -base64 32)"
# Internal and test accounts left out of metrics (optional): Cognito subs, club ids and emails,
# comma separated. +uitest and +huntclubuat addresses are internal without being listed.
aws ssm put-parameter --name /hunt-club-mesh/dev/internal-accounts --type StringList \
  --value <sub>,<club id> --overwrite
```

- The club API records them (and, for `map_pack_built`, the map-pack builder, and for the billing events, the Stripe webhook, which may only `PutItem` in `EVENTS#` partitions). Both read the key (`EVENT_USER_KEY_PARAM`) and the lists (`INTERNAL_ACCOUNTS_PARAM`, `OPERATOR_SUBS_PARAM`); the club API also reads an account's email and creation date from the user pool (`AdminGetUser`) once, on its first request, for `account_created` and the `+uitest` check. The email is never stored or logged.
- An account's email is checked against the list when the account is first seen; prefer listing subs, which apply to every later event at once.
- Delete account (`DELETE /me`) deletes every row with the account's `userHash` (they are all on GSI1 under `EVENT_USER#<userHash>`), at once and again after its sign-in is deleted.
- A failed recording never fails the request; it is logged as `product_event_unrecorded` with the error's name only.

## Metrics

The weekly metrics snapshot (product order item 6; definitions, hand count and cost in [docs/METRICS.md](../docs/METRICS.md)). The `Metrics` Lambda runs daily at 06:17 UTC on its own EventBridge rule (`METRICS_SCHEDULE`), counts the last whole UTC day and its week to date from the product events, the billing items and the beta list, and writes `METRICS#DAY` / `METRICS#WEEK` snapshots (plus its club facts and cursor) in the shared table. It reads only the internal-accounts parameter (`INTERNAL_ACCOUNTS_PARAM`; `METRICS_CONFIG`), no secret; it may only Query `EVENTS#*`, GetItem `SUBSCRIPTION#*`, Query GSI1's `SITE_FORMS#WAITLIST`, and GetItem, Query and PutItem `METRICS#*`. It sends no email: operators read `GET /operator/metrics` (the latest snapshots and their METRICS block, `text`), and the coordinator pastes the block into the daily status email. Nothing to set up by hand: the first run backfills from the retained events.

## Billing backfill

Clubs that subscribed before the lifecycle fields have none of them (`trialStartedAt`, `firstPaidAt`, ...), so their next paid invoice would count as a first payment. Run the backfill once after the deploy, for each such club (in dev, the two test clubs), from **CloudShell** in the dev account (`us-east-1`; CloudShell's credentials are used):

```sh
git clone https://github.com/Overcastly-AI/hunting-club.git && cd hunting-club
npm ci
npm run backfill-billing -w @huntclub/infra -- --env dev --club <club id> --club <club id>
```

- For each club it reads the subscription the club follows, fetches it and its paid invoices from Stripe with `/hunt-club-mesh/<env>/stripe-api-key`, and applies it like a webhook event (club-data `applyStripeEvent`) under the event id `evt_backfill_<subscription id>`: the lifecycle fields are filled, and `trial_started`, `subscription_activated` (its first paid invoice, never a renewal) and `subscription_canceled` are recorded with Stripe's own times, if the event key is set.
- Safe to run twice: a second run answers `duplicate` and changes nothing, and a webhook event about the same trial or payment never adds a second event.
- It refuses a key that is not Stripe test mode (`sk_test_` / `rk_test_`). It prints `<club id>: <outcome>` per club (`applied`, `duplicate`, `no_subscription`, `not_ours`, `unknown_price`), never a key. It needs `ssm:GetParameter` (with decryption) on the environment's parameters and `GetItem`, `PutItem` and `TransactWriteItems` on the club table.
- The club ids are the clubs' `clubId` on their `SUBSCRIPTION#<club>` items in the table; they are not kept in the repo.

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

The contour lines are pre-built, not drawn on the device: AWS Terrain Tiles (Terrarium) elevation at tile zoom 14 (about 8 m a pixel in Alabama), `gdal_contour` every 20 ft, then `tippecanoe` into one vector PMTiles archive (layer `contour`, `ele_ft` in whole feet; 200 ft lines from tile zoom 10, 40 ft from 12, every 20 ft at 14, which the map overzooms). Constants: `CONTOURS` in `@huntclub/shared/contours`; plan: `src/contours/plan.ts` (its grid and blocks: `src/contours/grid.ts`); commands: `bin/contours.ts`. GDAL and tippecanoe come from Ubuntu's apt and run only on a GitHub Actions runner or a workstation.

- **What is built, and when:** `TILE_COVERAGE` (`@huntclub/shared/tileCoverage`) names the regions (Alabama and the dev clubs: `TILE_COVERAGES.starter`) and the version each archive goes up under; `CONTOURS.version` and `PUBLIC_LAND.version` read it, so the style, the map-pack builder and the build always agree. Actions → Contours → Run workflow runs it: its first job (`contours.ts status`) reads the first byte of `contours/<version>/contours.pmtiles` on the tile host. Up: nothing is built. A 404: it builds. Anything else fails the run rather than guess. Nothing is run by hand.
- **The build:** in blocks, one parallel job each (a block is one tile at zoom 6, `BLOCK_ZOOM`; `contours.ts plan` lists them, Alabama and the dev clubs are 4). Each job builds the coverage's cells that touch its block and stages `contours/<version>/shards/<block>.pmtiles`; the join job joins the blocks' own tiles (`@huntclub/pmtiles` `planJoin`/`writeJoin`: no tile is decoded, inputs read by range through presigned URLs, the output streamed into the bucket, so a runner's disk never holds the archive), checks the size and the archive where the maps read it (`contours.ts verify`), deletes the shards, and leaves `contours/<version>/contours.pmtiles`. A failed or short upload is deleted, so the next run builds it again. Uploads use the `hunt-club-mesh-tiles-upload-dev` role (GitHub OIDC, dev environment, only under `contours/` and `public-land/`).
- **Until it is up:** the layer picker (app and web) shows Topo lines, and Public land, as "Not available yet" (`NOT_AVAILABLE_YET_NOTE`, `useTileHost`: the same one-byte read, a 404 through `PmtilesMissingError`) instead of drawing nothing.
- **Extend it:** regions are `TILE_REGIONS` (`@huntclub/shared/tileRegions`: every lower-48 state and DC by name, `new-york`, and `dev-clubs`), cut into a fixed 0.5° grid, so overlapping regions never draw a line twice. A new coverage is a new entry in `TILE_COVERAGES` with new versions (a key never changes: the edge caches it for a year). **Going national is one line:** `TILE_COVERAGE = TILE_COVERAGES.lower48` in `packages/shared/src/tiles/tileCoverage.ts`; merging it points the maps at the new versions, and Run workflow on Contours and Public land builds both archives under them. Left off (owner decision 2026-12-08: stay free, Alabama and the dev clubs only); see the cost below and the notes in the national bullet.
- **Locally:** `apt-get install gdal-bin tippecanoe`, then from `infra/` `npm run contours -- build --regions alabama --cells -172_66 --work /tmp/c --out /tmp/cheaha.pmtiles` (one cell: Cheaha) and `npm run contours -- verify --file /tmp/cheaha.pmtiles`. Pull requests that touch the build run exactly this.
- **Club packs:** the map-pack builder cuts the property out of the hosted archive with our own PMTiles reader and writer (`extractArchive`, no extra tool) and stores it beside the pack as `packs/<clubId>/<packId>.contours.pmtiles` (`hostedArchivePackKey`); the pack records `contoursBytes`. A property outside the hosted regions gets a pack without contours.

**Disk.** Each cell's lines are tiled on their own and deleted before the next cell (a steep cell's lines are about 400 MB as GeoJSON), so a block needs only one cell's lines plus its cells' archives, and the join streams: well inside a runner's free disk.

**Cost.** Runner minutes only, and the S3 storage. A cell (0.5°, about 640 elevation tiles) took 12 to 80 s, 35 s on average, over 38 Alabama cells (measured 2026-12-06), and makes 1 to 10 MB (Cheaha, the steepest, is 9.7 MB). Alabama with the dev clubs is 92 cells in 4 blocks (the largest 64 cells): about an hour of runner time, under 90 minutes end to end, free on this public repo, and well under 1 GB in S3 (about $0.02 a month). **A national (lower 48) build** (`TILE_COVERAGES.lower48`, not built) is 4,200 cells in 66 blocks (the largest 143 cells, about 3 hours at the slowest measured cell, inside the 6-hour job limit): some 40 to 95 runner-hours, $0 of Actions minutes on a public repo (reading the Terrain Tiles is free), and an archive of roughly 15 to 30 GB, about $0.35 to $0.70 a month in S3. Before turning it on: the upload role's sessions last 1 hour (`maxSessionDuration` in `tiles-stack.ts`), which a 15 to 30 GB streamed join may outlast, and `aws s3 cp -` needs `--expected-size` past 50 GB. Rebuild only when the elevation changes (rarely).

## Public land

Public land is USGS PAD-US as our own vector tiles, not the live ArcGIS export (which failed CORS in Chromium): the official PAD-US 4.0 state downloads (USGS Gap Analysis Project, public domain, https://doi.org/10.5066/P96WBCHS; one zip per state from ScienceBase item `652d4f80d34e44db0e2ee45c` at its direct address, read in place with GDAL's `/vsizip/`; the release, item and file names are `PADUS_RELEASE` in `@huntclub/shared/publicLand`), the Fee layer only, `ogr2ogr` to degrees keeping only the legend's fields (`Mang_Type`, `Mang_Name`, `Pub_Access`, `Des_Tp`, `Unit_Nm`), then `tippecanoe` into one vector PMTiles archive (layer `public_land`, tile zooms 6 to 13, which the map overzooms). Constants: `PUBLIC_LAND` in `@huntclub/shared/publicLand`; plan: `src/publicLand/plan.ts`; commands: `bin/public-land.ts`. The regions are the contours' (`TILE_REGIONS`, `TILE_COVERAGE`).

**Why 4.0, not 4.1 (2026-12-08).** ScienceBase moved the PAD-US 4.1 files (the state zips and the national geodatabase) behind its new file manager: the old direct address answers 404 and the item's `downloadUri` is a JavaScript page, with no public direct link. The 4.0 state zips still download directly (Alabama: 51,546,727 bytes, as the item lists, a zip whose `PADUS4_0_StateAL.gdb` has `PADUS4_0Fee_State_AL` with the same fields and `Mang_Type` codes). Upgrading to 4.1 (or later) is a later change: once a public direct link exists, update `PADUS_RELEASE` and bump `TILE_COVERAGES.*.versions.publicLand` so the new build is a new key.

- **What is built, and when:** the coverage's (`TILE_COVERAGE`, as the contours'). Actions → Public land → Run workflow runs it: it checks `public-land/<version>/public-land.pmtiles` on the tile host (`public-land.ts status`) and, only on a 404, one job downloads each state's zip (deleting each once read: `PUBLIC_LAND_CLEAN`), builds, checks (`public-land.ts verify`), uploads it with the `hunt-club-mesh-tiles-upload-dev` role and checks it again where the maps read it (a bad upload is deleted). Nothing is run by hand.
- **Locally:** from `infra/`, `npm run public-land -- build --regions alabama --within -86.0,33.3,-85.6,33.7 --work /tmp/pl --out /tmp/cheaha-pl.pmtiles` (Cheaha's corner) and `npm run public-land -- verify --file /tmp/cheaha-pl.pmtiles`. Pull requests that touch the build run exactly this.
- **Club packs:** cut into each pack beside it as `packs/<clubId>/<packId>.public-land.pmtiles` (`extractArchive`, `hostedArchivePackKey`); the pack records `publicLandBytes`.

**Cost.** Alabama with the dev clubs: a 52 MB and a 61 MB download (4.0), under a minute of runner time, and a 2.8 MB archive (measured 2026-12-08; pennies a year in S3). **A national (lower 48) build** reads the 49 state zips (about 2.7 GB in 4.0), some 20 to 40 runner-minutes in one job (its timeout is 120 minutes), and an archive estimated at 300 to 600 MB (not measured). PAD-US is republished about once a year: rebuild then.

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
