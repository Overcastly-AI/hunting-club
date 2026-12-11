# Project status

Coordinator log. Updated by the coordinating session; read this first when resuming.

## Working agreements

- AWS changes are requested by email to the owner with a subject starting with `Grok Bot`. Grok Bot configures AWS.
- **Secrets (owner decision 2026-11-26):** project secrets live in AWS SSM Parameter Store as SecureString, standard tier, free (`/hunt-club-mesh/<env>/<name>`). Not Secrets Manager: it costs $0.40 per secret per month. They may be sent by email between the coordinator and Grok Bot; the owner accepts that and will rotate them later. Never put secrets in the repo, PRs, commit messages, logs or worker briefs; Lambdas read them from Parameter Store at runtime. Every secret that travels by email is listed under "Rotate later" below.
- Commit messages never credit Claude or other AI tools (enforced by `.githooks/commit-msg`).
- Stop and ask the owner before: spending money, open decisions in `docs/SPEC.md`, emails to anyone other than the owner, deleting anything.

## AWS environment (dev)

| Item | Value |
|---|---|
| AWS account | 054825383623 |
| Region | us-east-1 (everything, incl. CloudFront certs) |
| Dev domain | `huntclub-dev.jaycobjones.com` (parent `jaycobjones.com`, zone Z034387627ELT5Y50SBHP) |
| Dev hosted zone | Z041480814OY68TGPM84F |
| ACM certificate (ISSUED) | arn:aws:acm:us-east-1:054825383623:certificate/ece3d63e-c299-4106-b448-88b7bb3dcb48 (covers apex + `*.huntclub-dev.jaycobjones.com`) |
| Budget | `hunt-club-mesh-monthly`, $5/month, alerts 50/80/100% |
| Tags | Project=hunt-club-mesh, Env=dev |
| Deploys | Grok Bot runs `cdk deploy` from the repo when a request says "deploy" (after synth + diff checks) |
| Data layer owner | CloudFormation stack `HuntClubMeshDataDev`, built by Grok Bot at the owner's direction (06:32 UTC), Retain policies. **The CDK references these, never defines them.** `HuntClubMeshDataDev` is the stack and CDK construct id, not the table name (corrected 2026-11-28) |
| DynamoDB table | `hunt-club-mesh-dev` (arn:aws:dynamodb:us-east-1:054825383623:table/hunt-club-mesh-dev), PK/SK (S), GSI1 = GSI1PK/GSI1SK (ALL), on-demand, PITR off, deletion protection on, TTL `expiresAt` (Request #2) |
| Cognito user pool | `us-east-1_0W2YbjVht` (Essentials, email username, first factors PASSWORD + EMAIL_OTP; the app uses EMAIL_OTP only), default email sender (~50/day; SES later per owner) |
| Cognito app client | `5dn1jcrnef1v6cfv6da0i7qtne` (public, ALLOW_USER_AUTH + refresh) |
| Cognito web client | `6mpfpr6nrdqddim7trfqckegu5` (`hunt-club-mesh-dev-web`, no hosted UI) |

**Reading Grok Bot replies:** always open the full thread with `get_thread`. Search previews show stale message counts and miss replies.

**Never use `-in:sent` in Grok Bot searches (lesson 2026-12-02).** Grok Bot writes from the owner's address, so its mail carries SENT. That filter hid the UI Director (11-28 21:59, 11-29 15:10) and UAT retest (11-28 19:17) emails until 12-02 15:10; both answered ~15:20. List threads by date and open each with `get_thread` (METADATA_ONLY to triage).

## AWS requests (Grok Bot)

| # | Sent | Request | Status | Result |
|---|---|---|---|---|
| 16 | Not sent yet | Shorter Cognito access-token lifetime on both clients (now 1 h), from the 2026-12-09 security audit | To send (coordinator) | |
| 15 | 2026-12-09 | Entitlement signing key for dev: SSM SecureString `/hunt-club-mesh/dev/entitlement-signing-key` (Ed25519 private key, PKCS#8 PEM, `aws/ssm` key) | **Done** 2026-12-09: key created, version 1 (value not recorded here). Public key (JWK x) `RKHpBzrUqr1bWwS_fHJ9HebdnLQRbyP4oFIxPofXCBU` | Public key in `CLOUD_ENVIRONMENTS.dev.entitlementKeys`; the club API's read and decrypt grant is in #327 (entitle-fix). **DONE, verified 2026-12-09:** the Lambda can read the key, and `kms:Decrypt` is scoped to it |
| 13 | 2026-12-05 18:10 | Stripe test mode for dev: SSM SecureString `/hunt-club-mesh/dev/stripe-api-key` (owner's restricted key `hunt-club-mesh-dev`, created 17:41 UTC) and `/hunt-club-mesh/dev/stripe-webhook-secret`; thin-event webhook destination to StripeWebhookUrl for the 8 handled events; report test Price IDs and Customer portal status | **Done** 2026-12-05: both SSM SecureString parameters set (values not recorded here), thin-event webhook destination to StripeWebhookUrl. Test prices (club_standard): month `price_1UjMuaCdk3GsFrgNYNX8mnlm`, year `price_1UjMuaCdk3GsFrgNkA9D5acV` | Price IDs in infra/config/dev.ts (#220, merged; Deploy dev succeeded). **Verified** by the UAT retest 2026-12-05 (#220–#228): Stripe test Checkout started the club plan trial (runs through 2026-12-19) and the webhook landed |
| 12 | 2026-11-28 | Active test plan for the UAT map pack build (UAT 15:09 got 403 club_inactive) | **Done** 16:40 UTC: UAT Test Club 045585cf-5f17-4e03-ae02-8438629189ca in `hunt-club-mesh-dev`: planId club_standard, status active, paidThrough 2026-12-28; Stripe ids marked test_uat_seed. Cost under $0.01. Note: the Request #9 seed is a different "UAT Test Club" (04f40d22-a9c5-4c23-864b-13c69df41aef). Correction: the dev table is `hunt-club-mesh-dev`; `HuntClubMeshDataDev` is the CDK construct and stack id | **Verified** in UAT retest 11-28 19:17 (read 12-02): Billing shows Active, renews 2026-12-28; build POST 202; Topo pack Ready at 288 KB |
| 11 | 2026-11-26 19:10 | Cognito AuthSessionValidity 3 → 10 min on both clients (codes arrive in 8–11 s; hunters on weak signal) | **Done** 19:41 UTC: AuthSessionValidity 3 → 10 min on both clients = EMAIL_OTP code lifetime (API flow). Template updated | Copy update in club-data PR A |
| 10 | 2026-11-26 18:10 | Owner rule: long-lived sign-in for hunters out of service. App client refresh token 365 d, web client 30 d (access 60 min unchanged, revocation on) | **Done** 18:36 UTC: app client refresh 365 d, web 30 d, access/ID 1 h, revocation on; Grok Bot's HuntClubMeshDataDev template updated. Existing tokens keep 30 d until next sign-in | |
| 9 | 2026-11-26 17:08 | Seed dev "UAT Test Club" (seed:dev) for jonesjaycob+uitest@gmail.com once that user exists | BLOCKED 18:09 UTC: +uitest CONFIRMED but seed failed `Invalid UUID` (z.uuid rejects Cognito subs without RFC variant bits) — fix PR #59 merged; **Done 19:04 UTC**: UAT Test Club 04f40d22-a9c5-4c23-864b-13c69df41aef (admin +uitest), area North Timber, stands Creek Bottom / South Field Blind / Ridge Ladder, entitlement to 2027-02-24. Earlier: WAITING: +uitest not yet signed up (UAT signed up +huntclubuat at 17:39 UTC; returning sign-in blocked by 8-digit code bug) | |
| 8 | 2026-11-26 16:37 | UAT blocker: Cognito sign-in emails don't arrive. Diagnose; SES domain identity huntclub-dev.jaycobjones.com (DKIM, MAIL FROM, DMARC p=none), pool EmailConfiguration → SES DEVELOPER, verify test recipients (sandbox), AutoVerifiedAttributes email | **NEEDS OWNER APPROVAL** 16:40 UTC (SES not yet an approved service). Diagnosis: pool has 0 users; client never called SignUp because PreventUserExistenceErrors hides unknown users (fix PR #51); pool on COGNITO_DEFAULT, which can't deliver EMAIL_OTP; Essentials plan (free ≤10k MAU) | **Owner approved 16:49 UTC** (SES now an approved service for dev; stay in sandbox). Client fix #51 merged. **Done 17:00 UTC (partly):** SES domain identity huntclub-dev.jaycobjones.com DKIM SUCCESS, MAIL FROM mail.huntclub-dev…, DMARC p=none; pool EmailConfiguration → DEVELOPER from no-reply@huntclub-dev.jaycobjones.com; test email delivered. Both SES test recipients verified 17:04 UTC. |
| 7 | 2026-11-26 16:12 | Fix OIDC trust: Deploy dev run 45855450992 (owner, 16:05) failed at AWS credentials with `Not authorized to perform sts:AssumeRoleWithWebIdentity` (env + variable OK; role ARN correct). Find the token's sub/aud in CloudTrail, match the trust policy (still this repo + dev env only) | **Done** 16:09 UTC: GitHub uses a customised OIDC sub with IDs; trust sub now `repo:Overcastly-AI@282247350/hunting-club@1472690296:environment:dev`, aud sts.amazonaws.com | **Deploy dev works:** run 45855450992 attempt 2 succeeded 16:12 UTC (OIDC ok). Future deploys: Actions → Deploy dev |
| 6 | 2026-11-26 15:37 | Redeploy dev from CloudShell at main c5685ed (#46 club API init fix, #41 map pack builder, #44, #45) | **Done** 15:54 UTC (code = main 09d833c): both stacks UPDATE_COMPLETE; MapPackBuilder Lambda added (no reserved/provisioned concurrency, 900 s, logs 14 d); GET ClubApiUrl 404 (was 502) — club API healthy. Note: repo default branch is `claude/amazing-newton-q7bbpo`, should be `main` (owner to change). | Expect GET ClubApiUrl no longer 502 |
| 5 | 2026-11-26 14:47 | GitHub: `dev` environment (main only), repo var `AWS_DEPLOY_ROLE_ARN`, run Actions → Deploy dev (skip the run if the CloudShell deploy already went). Owner requested | **Blocked** 15:06 UTC: Grok Bot's GitHub tools can't create environments or variables; step 3 skipped (CloudShell deploy done). Owner created `dev` env + `AWS_DEPLOY_ROLE_ARN` (15:45 UTC, unverified). Workflow not yet run: coordinator's GitHub token gets 403 on workflow dispatch; owner couldn't start it either. | Expect run URL + ClubApiUrl, StripeWebhookUrl |
| 4 | 2026-11-26 14:45 | GitHub OIDC provider + role `hunt-club-mesh-github-deploy-dev` (trust repo:Overcastly-AI/hunting-club:environment:dev; may only assume the 4 cdk-hnb659fds roles). **Owner approved ("Yes GitHub")** | **Done** 14:45 UTC: role `arn:aws:iam::054825383623:role/hunt-club-mesh-github-deploy-dev`, OIDC provider `arn:aws:iam::054825383623:oidc-provider/token.actions.githubusercontent.com`, inline policy AssumeCdkBootstrapRoles, 1 h session. Grok Bot also trying the Request #3 deploy from CloudShell at the owner's request (result pending in #3 thread). | Then owner: GitHub `dev` environment + repo var `AWS_DEPLOY_ROLE_ARN`, run Actions → Deploy dev |
| 3 | 2026-11-26 | First CDK deploy: bootstrap + HuntClub-dev-Web + HuntClub-dev-Api (no Stripe yet) | **Done** 14:59 UTC from CloudShell (commit a404fd8). Site https://huntclub-dev.jaycobjones.com 200. ClubApiUrl `https://cmiavlwk3hqfou64bhxdbinhvm0rkxuj.lambda-url.us-east-1.on.aws/` (was 502: ESM bundle `Dynamic require of fs`; fix PR #46), StripeWebhookUrl `https://ehbje6gqn4puhaukhpcke7drja0rajrt.lambda-url.us-east-1.on.aws/`, CloudFront E3BU22QW9C8JW8 (d1be7otts0728y.cloudfront.net). Logs 14 d, tags ok, no provisioned concurrency. | Redeploy after #46 merges |
| 2 | 2026-11-26 | Enable TTL `expiresAt` on the table; add web app client to the user pool | **Done** 06:37 UTC | TTL enabled; web client `6mpfpr6nrdqddim7trfqckegu5` |
| 1 | 2026-11-26 | Dev subdomain: Route 53 hosted zone, delegation, ACM wildcard cert | **Done** 06:07 UTC (verified NS via public DNS) | See "AWS environment" below |

## How the project runs

- **Usage limit (2026-11-26):** 7 workers + coordinator hit the plan's 5-hour usage limit at ~06:55 UTC; everything stopped until the 09:30 reset. Run at most 3 workers at a time, prioritise merges, and keep worker messages short. Hit again at 11:41 UTC with 3 workers (reset 14:30). **Now at most 2 workers** (club-data on #41, onboarding on M12 app side); web worker paused with M13 + map-packs admin pushed to agent/m2-research.
- **Weekly usage limit (2026-11-28):** two workers stopped on the weekly limit. The coordinator session was idle from 11-29 to 12-02. Both workers resumed on 12-02 after the reset.
- **Disk (2026-11-28):** the session disk filled up (317 MB free); merged, clean worktrees were removed. Workers must remove their worktree after their PR merges. Kept for review: `dawn-scene-integration` (agent-a7b24208a7567ba14, 4 unpushed commits). `followups-1127` was triaged 12-02 and removed: its staged index was a pre-merge leftover (tree of 6399ec5) that would only have reverted #94; the real work is on main via #96. Nothing ported.

- The owner delegated full control to the coordinator (2026-11-26). Hard limits that still need the owner: spending money beyond free tiers and the dev DNS zone, deleting the owner's data, emails to anyone but the owner.
- Coordinator session: `session_01QS5dr3XTYjo26Gf4MeA3GC`. Wakes hourly at :34 via scheduled task `trig_01SRzKhjqQDZWWfR6krcCifn`: checks Grok Bot email, workers and PRs; reviews and merges; starts the next tasks.
- Worker sessions can only push to the branch they were created with. Reuse a session for a new task only on that same branch (reset to main after its PR merges); otherwise start a new session.
- **Never leave a worker idle (owner rule):** the moment a worker finishes or stops, give it the next task (reuse the idle session) or start a new one. Timed wake-ups are only a backup; worker messages are the main signal.
- Workers: separate cloud sessions, up to ~5 at a time on non-overlapping files, one task each, branch `agent/<task>`, PR into `main`. Playbook: `docs/AGENTS.md`.
- **Email is checked every 30 minutes** (owner rule): hourly check-in at :34 (`trig_01SRzKhjqQDZWWfR6krcCifn`) plus an email check at :04 (`trig_01RboB5HqcNxpdXgKpAZU6YK`), both opening every thread in full.
- Daily status email to the owner around 13:00 UTC, subject starting "Hunt Club Mesh status" (never "Grok Bot", which is reserved for AWS requests). Last sent: 2026-12-09 13:35 UTC. Previous: 2026-12-08 13:10 UTC, 2026-12-07 13:06 UTC (msg 1a2509b9ecaa8988), 2026-12-06 13:05 UTC, 2026-12-05 13:35 UTC (msg 1a2466a60a10e555), 2026-12-04 13:05 UTC, 2026-12-03 13:05 UTC, 2026-12-02 13:05 UTC (it noted the missed days). None went out on Nov 29, 30 or Dec 1 (coordinator idle, see above).
- Commits authored as `Overcastly-AI <282247350+Overcastly-AI@users.noreply.github.com>`.

## Workers

| Task | Session | Branch / PR | Status |
|---|---|---|---|
| UI Director #349 review: Billing first-visit alert drawn in the frame the cards load | — | #353 | Closed by merge (900f02e) |
| UI Director #346 review: Billing first visit draws the paid shape | — | #349 | Closed by merge (9a6d628) |
| Plain database writes no longer join another transaction (`takeDatabaseTurns`) | — | #348 | Closed by merge (cb27568) |
| STATUS: #343-#346 merged, UAT and UI review rows, open first-paint item | — | #347 | Closed by merge (4156443) |
| Cached per-club shapes for Billing and Stands and zones; smaller first paint | — | #346 | Closed by merge (b478a4f) |
| Leaving a party: late OverdueAlert, Ask for a Hand ends, chat notices withdrawn | — | #339 | Closed by merge (c4caaac) |
| Leaving a free party clears that party's local data and checks the hunter out first | — | #338 | Closed by merge (b1aaff9) |
| Storage self-audit (`serializeTransactions`, replaced by `takeDatabaseTurns` in #348) | — | #337 | Closed by merge (95d7a02) |
| STATUS log | — | #336 | Closed by merge (c108510) |
| UI Director re-review of #329 (cold-load skeleton, contours, Find me, 48px touch floor) | — | #332 | Merged ae17528 |
| UI Director 2026-12-08 fixes (375px chrome budget 26%) | — | #324 | Closed by merge (ac6a1d6) |
| Mesh wire-compatibility audit fixes | — | #323 | Closed by merge (e169949) |
| Platform: Android background start, revoked permissions, precise spot pin, alert and battery warnings | — | #322 | Closed by merge (d8fd677) |
| Ask for a Hand before the radio links; "Still out?" without the radio | — | #321 | Closed by merge (377ea50) |
| Club sync: idempotent creates, one sync at a time, no waiting on the network | — | #319 | Closed by merge (b70d730) |
| Mesh: a failed radio write no longer stalls the send queue | — | #318 | Closed by merge (a11718e) |
| Club keys: a scanned Club QR replaces the saved admin key; safe map pack replace | — | #317 | Closed by merge (21108b9) |
| Reset club key on web and app, offered after switching to Zone only | — | #315 | Closed by merge (bd5ffe5) |
| Zone only: a zone with a hunter in it is occupied, as a taken stand | — | #314 | Closed by merge (55f1fa3) |
| Club QR: Zone only links carry the channels as `zcs`, so older apps cannot join | — | #313 | Closed by merge (6aedef7) |
| Club API: Zone only holds for every admission; zone, property and pack fixes (authz gaps) | — | #312 | Closed by merge (f36facf) |
| Location privacy: check-out ends Ask for a Hand, radio sharing retries, help sends at once | — | #310 | Closed by merge (19b02a1) |
| Overdue alerts: never a zone-only hunter's point, never the sender's own | — | #309 | Closed by merge (57b2da3) |
| Docs: say zone where the product now does (DESIGN, SPEC) | — | #308 | Closed by merge (cafb3b3) |
| Map packs: never orphan files of a pack deleted while it builds | — | #307 | Closed by merge (2d20fe6) |
| App screenshots: add a Zone only club shot (zone-only) | — | #306 | Closed by merge (ed8986e) |
| Map chrome: hold an upright iPhone SE to the budget; compact the draw bar's count line | — | #305 | Closed by merge (126d52d) |
| Site pictures: fresh captures with zones and location privacy (`site-shots`) | — | #304 | Closed by merge (b43cf9f) |
| Permission reasons have one source for the iOS prompt and the in-app explanation (`perm-copy`) | — | #302 | Closed by merge (1a22381) |
| Web: pages mark reloads busy; tests wait for loaded data (`web-pages-race`) | — | #301 | Closed by merge (300a537) |
| Site and legal copy: properties, zones and the club location policy | — | #300 | Closed by merge (b7f32ba) |
| Harvests keep the zone where they were logged (SQLite 28) | — | #299 | Closed by merge (0a7a92a) |
| Web: row names hold their visible label (WCAG 2.5.3); tests wait for My club's data | — | #298 | Closed by merge (0a7d596) |
| Location privacy: harvest shares send the zone under Zone only, with Add exact spot | — | #297 | Closed by merge (2c3b69f) |
| Design tokens: rename area to zone (zoneOutline, labels.zone, zoneLabel) | — | #296 | Closed by merge (ca6b43c) |
| Mesh sim (fake): a radio reboot closes the framed connection | — | #295 | Closed by merge (4c8ba2e) |
| Web draw bar: name every tool under its icon, Cancel in words | — | #294 | Closed by merge (960ec0c) |
| Milestone 17 Location privacy (club policy Exact or Zone only) | — | #293 | Closed by merge (3777104) |
| Properties: deleting a property removes its map pack files from S3 | — | #292 | Closed by merge (3edaa6a) |
| Milestone 16 Zones (areas become named zones of a property; /zones; SQLite migration 26) | — | #290 | Closed by merge (20526f6) |
| Tiles (hosted contours and public land verified at Cheaha; automatic build off; thumbnails regenerated) | — | #289 | Closed by merge (5ff4ab4) |
| Milestone 15 Properties (up to 20 per club, PROPERTY# items, lazy migration, a pack per property) | — | #288 | Closed by merge (49bcd31) |
| Public land upload step (run the upload check from infra) | — | #287 | Closed by merge (115688d) |
| Signal strength per person (`packages/mesh/src/signal.ts`, traceroute at most one per 30 s, PersonSignal) | — | #286 | Closed by merge (ff58fe9) |
| Other hunters' Ask for a Hand kept until closed (incoming-help-persist) | — | #184 | Closed by merge (9d919f1) |
| Safety-state audit (safety-state-audit: own check-in, Ask for a Hand, "Still out?" and heard check-ins persisted) | — | #183 | Closed by merge (7767d8b) |
| Radio services survive club syncs (radio-survives-sync) | — | #181 | Closed by merge (4afcdcb) |
| Mesh id follow-ups (meshid-followups: re-send a check-in after a renumber, refused-rename note) | — | #180 | Closed by merge (86f1f07) |
| App editing follow-ups (app-edit-followups: a mesh id for stands created offline; a UI message for refused edits) | — | #179 | Closed by merge (f047e6f) |
| Site /features board and map pack pictures (all 29 site images regenerated from run 47281729820) | — | #177 | Closed by merge (b36ab08) |
| Area outline dots, second attempt (circle layer over sampled edge points; Android drew no dots with line-dasharray or the #174 symbol layer) | — | #176 | Closed by merge (7281403); dots render in both themes and on the tablet board |
| Area outline dots as a symbol layer (web reads `areaOutline`) | — | #174 | Closed by merge (61596b0); dots still missing on Android |
| Screenshot script import fix (`openStandOnMap` to `checkin/placement.ts`; runTsEntries test) | — | #173 | Closed by merge (7f9dcd8) |
| Board map polish (ladder-stand marker and name, area visibility, tablet "Available stands" row) | — | #172 | Closed by merge (f546c18) |
| Board shot fixes (board ground and framing, tablet taskbar, pack wording) | — | #169 | Closed by merge (038aa9a) |
| Open club stands on the Map tab (`openClubStands`) | — | #170 | Closed by merge (dafe7b3) |
| Redesign follow-ups (halo 3px, HelpMarker geometry, label wrap at 200%, site placeholder captures) | — | #152 | Closed by merge (41b3fb1) |
| Redesign Phase 2c: app Map tab | — | #148 | Closed by merge (3596f7d) |
| Redesign Phase 2a: web My club map | — | #149 | Closed by merge (63b6b94) |

Active (2026-12-10): none; #321–#324 (platform and mesh audit fixes, UI review fixes), #332 through #358 closed by merge. Next self-audit: TBD. More than 2 workers allowed when the owner asks (owner direction 2026-12-07). Remote branch `redesign-2b` is left in place (the proxy refused the delete).

## Decisions log

| Date | Decision | Why |
|---|---|---|
| 2026-12-08 | Under Zone only a zone with a hunter in it is occupied: its stands show taken and check-in there follows the taken-stand rule (owner, 2026-12-08) | A zone-only CheckIn names no stand, so an occupied stand showed open; the zone is the unit of occupancy, and a stand taken this way shows no name |
| 2026-11-26 | Own thin Meshtastic client on `@meshtastic/protobufs`; no `@meshtastic/core` | Core removed upstream; needs heavy polyfills |
| 2026-11-26 | `react-native-ble-manager` 13.x instead of ble-plx | ble-plx legacy-bridge only, rewrite stalled |
| 2026-11-26 | Private port 314 + app-level receipts | Broadcast acks only prove one neighbour heard |
| 2026-11-26 | App IDs `com.overcastly.huntclub` (iOS and Android) | Owner's GitHub org; hard to change after store upload |
| 2026-11-26 | DRY with no shortcuts (owner rule) | One source of truth; shared code in `packages/` |
| 2026-11-26 | Android foreground service as a small in-repo Expo module | No library provides it; avoids a dependency |
| 2026-11-26 | Map packs (#41): deps `@aws-sdk/client-lambda`, `@aws-sdk/client-s3` (runtime-provided) and `pmtiles` (devDep, tests) approved | Builder Lambda needs them; no runtime cost |
| 2026-11-26 | `@resvg/resvg-js` (exact pin) as devDependency of `@huntclub/design` only, to render app icons/splash from the token logo mark | No SVG rasterizer in repo; build-time only, never in app/web bundles |
| 2026-11-26 | App stays signed in for 365 days (refresh token); web admin 30 days. Offline never signs anyone out: only an expired/revoked refresh token or explicit sign-out does. Field and club features (cached clubs, keys, stands, mesh) never need a token | Owner: hunters are out of service for long stretches |
| 2026-11-26 | Club pricing (owner, via UI Director email): $10/month or $100/year per club, yearly default "(2 months free)", 14-day free trial on both. Member limit, card-up-front, refunds, data-retention days still TBD. Stripe setup still on hold (owner) | Owner decision |
| 2026-11-26 | Public marketing site: separate `site/` package, react-dom/server prerender (no new deps), admin moves to `/app/`, real 404s, registry = single source for nav/sitemap/meta/CloudFront allowlist. No analytics vendor without owner approval (zero-cost CloudFront logs default). Invite preview endpoint deferred | Brief from UI Director 2026-11-26 |
| 2026-11-26 | Map packs public on CloudFront at unguessable UUID URLs | Public-domain USGS tiles; signed URLs not worth the cost yet |
| 2026-11-26 | Map pack builds: status building/ready/failed, one in flight per club, builder concurrency 1, tile cap derived from rate × timeout | Stay gentle with USGS and inside the 900 s Lambda limit |
| 2026-11-28 | On touch, the web club map zooms by pinch and double tap; no visible +/- buttons. Fit property in Layers is the one-finger way to zoom out | DESIGN "Map chrome" 3 and the coverage budget (SE at rest 21.1% of 25%) |
| 2026-11-28 | On both surfaces, "Show less" from the full sheet goes to half | One sheet behaviour for app and web |
| 2026-11-28 | Map packs stay a paid club feature. The no-plan state says so up front and links to Billing (#115) | SPEC: paid club feature; UAT 15:09 found the 403 copy misleading |
| 2026-12-02 | Short screens: SHORT_MEDIA with a shorter peek (48 web / 56 app) and a 48px tab bar; 48px targets kept (#125). Short windows get a 360px side sheet (`mapChrome.sheet.side`) (#127) | iPhone 15 landscape chrome was 31% against the 25% budget; now every phone state, Safari landscape included, is within 25% |
| 2026-12-02 | The stand editor opens at the peek with "Put at the cross" in the draw bar, on every phone (#127). Needs UI Director review (reply in the UI Director thread) | At half it covered 55–58% |
| 2026-12-02 | Roster "Invite members" header button is secondary (#131) | One primary invite CTA per page |
| 2026-12-02 | Hero (#132): sunset moves to the You plate; the mesh line is dropped, the pitch keeps "no cell service" | At most 5 plates; CTA above the fold on 390x844 |
| 2026-12-02 | App editor peek has a single "Add" button (coordinator accepted, #134) | Matches the web "+ Add" |
| 2026-12-03 | Full visual redesign on shadcn/ui (UI Director order 02:41, relayed as owner-directed; the user confirmed directly ~13:10). Phases 1a–1d, 2a–2c, 3, 4. App path B (hand port); keep MapSheet (no Vaul); shared `packages/ui`; pins incl. tailwindcss 4.3.5 | The owner rejected the app. UI Director accepted the plan 14:57 with conditions (app matches web; CSP test before the Phase 1 merge, done in #144; ship 1b and 1c visibly together; no stalling) |
| 2026-12-03 | Design with the CLAUDE.md defaults (Archivo, 48px hit area, body 16, map text 13) while the owner has not answered the four rule conflicts (Archivo vs Inter, 48 vs 44, body 16 vs 14 on desktop, map text 13 vs 12) | CLAUDE.md rules stand until the owner changes them; the UI Director says these are for Jaycob |
| 2026-12-03 | Owner decisions D1 to D5 (`docs/design/decisions.md`, from #143) | **Still open** after the redesign shipped, waiting on the owner |
| 2026-12-08 | Public land uses PAD-US 4.0, not 4.1 | PAD-US 4.1 downloads moved behind ScienceBase's new file manager (404) |
| 2026-12-08 | Map data stays free: Alabama plus the dev clubs only, built on free GitHub runners (the repo is public). lower48 is prepared but off. Automatic build off now that the archives exist (#289) | No spend on tiles; contours about 471 MB, public land 2.7 MB |
| 2026-12-08 | Location privacy (owner rule): "Default is set by the admin. Lowest level being exact. If club policy is exact then no buddy can show zone only." | Owner decision for Milestone 17 |
| 2026-12-08 | Milestone 17 proceeds on defaults while the owner questions (sent 2026-12-08) are open: new clubs default to Exact; stands under Zone only show only the zone; an overdue hunter under Zone only shows exact automatically (leaning; alternative last zone); property cap 20; Zone only can be chosen only once all members' apps are new enough; parties follow the club policy. Background location for zone updates waits on the owner's OK | "Audit yourself and don't always wait" (owner direction 2026-12-07); each default is easy to change |
| 2026-12-02 | Map labels give way to the sheet as drawn (plus scale and credit), not the whole column `openMapInsets` keeps clear; the property fit still uses `openMapInsets` (coordinator, #137) | Labels stay visible beside a narrow sheet; same rule on web My club and the app editor for parity |
| 2026-12-10 | Web secondary text (hints, captions, table headings) may use the 13 px `text-small` token; the 16 px rule is for body text (coordinator, rules audit (d)) | 13 px is UI_MIN_TEXT, the same floor as map text; body copy stays 16 px |
| 2026-12-10 | Basemap place labels stay in Noto Sans from the OpenFreeMap glyphs; Archivo applies to our UI text (coordinator, rules audit (e)) | The owner's recorded choice in `mapStyle.ts`; the basemap's own labels come from the free glyph server |

## Backlog (coordinator)

- Done: radio name (#32, #37), zod locale shim (#34, −243 KB), a11y pass (#39), deploy-dev workflow (#40, waits on owner deploy-path decision).
- Done: #42 sim CI fixed (firmware 2 s text limit; app now spaces texts), #16 closed. Screenshots skipped (needs react-native-web; not approved).
- Done: #41 map packs backend (global + per-club TTL locks instead of reserved concurrency, which new accounts can't spare), #43 harvest reports (M13).
- Active (2-worker cap): onboarding worker = M12 app side; web worker = map-packs admin PR. Paused: club-data, mesh, map, CI/board, weather.
- Done: #44 web map-packs admin, #45 app club map packs (M12 complete in code; device check of pmtiles://file:// in field-test plan), #46 Lambda ESM require fix + dev clubApiUrl.
- 17:23 UTC: first automatic Deploy dev (run 45866729496, #56) succeeded with smoke. Merged since 16:30: #47 DRY, #48 smoke + webhook 400, #49 TestFlight, #50 dev seed, #51 SignUp-first, #52 site 404/SPA, #53 web UI review fixes, #54 app icons, #55 legal drafts, #56 auto-deploy, #57 app legal screens.
- 18:35 UTC: web worker = marketing site Phase 1 (site/, /app move, pages, /join, OG); club-data worker = CLUB_PRICING + monthly/yearly + 14-day trial in Billing. #58 UAT retest fixes merged; #59 user-id fix open.
- 2026-11-27: #92–#96 merged and deployed to dev. #96 added the sample PMTiles pack deploy, the shared code entry and "Available" wording, one invite path, and a manual Android screenshot workflow (`app-screenshots.yml`). That workflow has not run yet: the owner must start it from the Actions tab (the coordinator token can't dispatch it).
- 2026-11-27: #98 (web stand detail drawer on the club map) and #99 (selected club cleared on sign-out, 403 no-access state) merged.
- 2026-11-27: merged and deployed to dev: #98 stand detail drawer (read-only, no coordinates, per SPEC); #99–#101 account-switch fixes from the UAT 18:50 MAJOR (web club keyed to the user, the 403 no-access state, the app hides other accounts' clubs, the radio and paid features follow the signed-in account); #102 display-name prompt (app and web, one shared name rule); #103 renamed names sync to clubs (queued offline). The app-screenshots workflow (`app-screenshots.yml`) is still waiting for the owner to run it from the Actions tab.
- 2026-11-28: **Merged and deployed:** #104 through #108. **Open owner questions:** the app-screenshots workflow run, Out now positions, the dawn scene, TestFlight or Android, the public theme toggle, Stripe and the older items. **Backlog:** the phone app has no property-line, stand or area editing yet. The web is the editing surface. App drawing tools are a later milestone.
- 2026-11-28: #109–#112 merged. App rest coverage has 2 points of headroom, so any new phone map chrome must replace something. The app still has no editing for the property line, stands or areas; the web is the editing surface.
- 2026-11-28 afternoon: **Merged:** #115 at 8c0179a; #116 at 73e791b (Deploy dev run 51 passed with smoke 16:36 UTC). **Merged later:** #117 at 1d2ff55 (phone map zoom; Deploy dev run 52, 17:19 UTC, smoke passed); #119 at d5a97c3 (phone layout; run 53, 17:35 UTC, smoke passed); #120 at b4e57c8 (flaky web test: Billing "Active" also in the club pill; Harvests and Stands assertions scoped); #118 (STATUS update). Retest emails to UAT and the UI Director 17:43 UTC.
- 2026-12-02: **Merged:** #121 at 0146ab9 (app parity: full-sheet chrome hide, boxless stand labels, shared area-label give-way `placeAreaLabels`); #122 at 5f0f22b (hero seam + shoot seam check); #123 at 702590a (STATUS); #124 at a5ed604 (web labels via shared `placeMapLabels`, themed halo, Show less to half, area names at every width from zoom 15); #125 at 954f359 (short-screen peek; iPhone 15 landscape 31.4% → 23.9%); #126 at 182a0ce ("Which stand?" picker for overlapping stands, `standGroups` in mapChrome); #127 at 3717f2b (side sheet on short windows); #128 at 8461ec4 (app editing, first slice: admins edit the property line and stands in the app; shared `draw.ts`, `standDraft.ts`, `mapChrome.draw`; general offline club-edit queue, migration 14 folds in the #103 name queue); #129 at c73e946 (admin pages: Stands two-pane, map pack polling, Build disabled while building, harvest seasons in shared, billing price label).
- 2026-12-02 evening: **Merged:** #131 at fa48354 (Roster single invite, map pack Download icon, `app-screenshots.yml` on push to main); #132 at a3960cf (hero: crisp fields, at most 5 plates, CTA above the fold); #133 at b0b56a8 (STATUS); #130 at 0d9b0f6 (myclub-polish: UI Director My club items, UAT editor fit, first view, Layers; shared nextTimeReadout and openMapInsets, which the app editor also uses via `pillWidth`; Stands page fitOnce); #134 at 9e5e7b7 (app areas editing: add, rename, corners, delete with confirm; offline area queue, migration 15; Map tab shows the line and areas read-only to every member via useClubGround; shared areaDraft.ts, PLACE_NAME_MAX, TEST_SQUARE, areaOutline token; device checks listed in the PR); #135 at a8118f0 (screenshots: screencap streamed to file, fixes `spawnSync adb ENOBUFS`; 1170x2532 frame; coverage diagnostics); #136 at 1d7552a (screenshots: no Expo dev menu or tools gear, coverage in both themes, editor and landscape shots).
- 2026-12-02 **App screenshots:** run 46932519619 (a8118f0) gave 1170x2532 shots, map at rest 23.1%; daylight shots to the UI Director 17:40. Run 46940643883 (after #136) is clean in dark, daylight and editor (rest 23.1%, editor 17.9%), dark and editor shots sent 18:58. It failed on purpose: app landscape Map at rest 31.0% (oversized chrome wrappers, tall tab bar, Check In wrapping in the side peek, stand label under the sheet).
- 2026-12-02 night: **Merged:** #137 at 6a3695f (app-landscape: wrappers fit their content, 48px short tab bar with `MOBILE_TAB_BAR_HEIGHT` in packages/design, stacked side peek, labels give way, opening fit); #138 at 881fd4b (STATUS); #139 at 0af40f9 (UAT 19:24 fixes: small-area editor fit, Stands side by side in landscape, site header one row, Today card clear of map buttons); #140 at d424817 (fixed-clock tests for the sunset and overdue readouts; main CI green again).
- 2026-12-02 **App screenshots green on main:** run 46953699914 (after #137): landscape Map at rest 20.7% (was 31.0%), portrait 20.5%, editor 17.9%. Sent to the UI Director 20:10.
- 2026-12-03 **Flaky web auto-hide tests** (`mapChrome.test.tsx`) failed #141 (docs only); suspected cause the #140 atTime helper; the re-run was refused (403). Fixed in #142.
- 2026-12-03 **Merged:** #141 at e7c60d6 (STATUS); #142 at edeca8f (auto-hide flake: the chrome pins in the 30 minutes before overdue; sign-in hash leak fixed with openAt); #143 at 6c2fe77 (design spec: spec, tokens, HTML mockups, shots, decisions D1–D5; mockups sent to the user; coverage desktop 3.1%, web phone 12.2%, app peek 19.5%); #144 (redesign 1a foundation: `packages/ui`, generated tokens, Tailwind v4, CSP-safe primitives with native dialog and NativeSelect, measured heights, CSP test); #145 (stands-flake: map data-settled flag, 12 of 12 passing runs); #146 at 4d35827 (redesign Phase 1: shell, sign-in, DESIGN.md and UI_REDESIGN.md rewrite, 1a touch-variant fix, larger sample pack); #147 at f62603d (redesign 2b: app components ported to the kit in app/src/ui, parity table, static Archivo cuts generated from the bundled variable font).
- 2026-12-03 **Deployed:** Phase 1 (#146, 4d35827) to dev at 17:00 UTC; smoke and Lighthouse green. Deploy notice and 5 JPGs sent to the UI Director 17:10 (msg 1a23ce3411f45e10, thread 1a239c6f50e7b7d1).
- 2026-12-03 **App screenshots:** run 47162615864 (after #147) passed; app coverage at rest 20.7%.
- 2026-12-03 **Merged (redesign Phases 2–4):** #148 at 3596f7d (Phase 2c app Map tab, with the three app screenshot review fixes); #149 at 63b6b94 (Phase 2a web My club; squash, screenshots trimmed to 2.8 MB JPG); #150 at 2c148b1 (Phase 4 public site); #151 at 5328352 (Phase 3 web admin pages on the kit, incl. the "0 stands" wording). **The redesign is complete: Phases 1–4 are on main and dev.**
- 2026-12-03 **Deployed to dev (deploy and Lighthouse green):** Phase 2 (#148, #149) 19:30 UTC; Phase 4 (#150) 19:59; Phase 3 (#151) 20:49.
- 2026-12-03 **Next:** redesign follow-ups worker (halo 3px, HelpMarker geometry, label wrap at 200%, site placeholder captures); UAT retest of Phase 3 and the site.
- 2026-12-03 **Merged:** #152 at 41b3fb1 (redesign follow-ups: 3px halo, HelpMarker on shared hunter geometry in warning gold, wrapped labels at large text, log-harvest shot); #153 at 9d21c6f (site: real Log a harvest capture on /features; the club board keeps its placeholder until a tablet capture exists).
- 2026-12-03 22:40 **Active (2 workers):** app-hud-fixes (UI Director MF1–MF3, Club tab title) and web-review-fixes (MF6–MF8, SF1–SF5). **Queued:** app legacy screen migration (MF4), site recapture (MF5).
- 2026-12-03 late: **Merged:** #154 (STATUS); #155 at aec5a1a (app HUD fill, Check In 48px, solid label halos, Club tab title); #156 at e3b4e94 (remaining app screens on the kit, legacy button tokens deleted; app tests 960); #157 at f13c093 (web and site fixes: Stands rows, Billing price, dark default, My club topbar, Harvests toolbar, Pricing CTA, phone menu, phone h1; shared `joinMeta` and `formatAcres`). **Active:** site-recapture (MF5), skeleton-overflow (loading skeleton scrolls 28px sideways at 390 on Roster and Harvests, also on main before). **Owner question:** OK to install a pinned Playwright in CI for the CSP check (`ci-csp-check`)?
- 2026-12-04 early: **Merged:** #158 (STATUS); #159 at 1fc0031 (site: fresh app captures, last placeholders removed); #160 at 4723fbf (loading placeholder fits phones: auto grid columns let fixed-width cells overflow; `SHAPE_GRID`); #161 (DRY: `joinMeta` everywhere, legacy app theme helpers deleted; app tests 959, one per-style case fewer because the ui type scale has 22 styles); #162 at 299ed75 (Deploy dev now triggers on `site/**`: site-only merges such as #153 and #159 had not deployed on their own). Deploy dev and Lighthouse green at 4723fbf. **Active:** shots-board-pack (app screenshot shots for the clubhouse board and a saved map pack, for /features); app-font-cleanup (stop loading the unused Archivo variable font).
- 2026-12-04 ~02:00: **Merged:** #164 (app stops bundling the unused Archivo variable font; Android export −662 KB; test: loaded families = used families); #165 at 8b730e5 (App screenshots: second emulator job on a 1280x800 dp tablet for the clubhouse board; saved club map pack shot; shots can require on-screen text; `samplePack` moved to `@huntclub/shared/sample`); #166 (**user-visible fix:** since #12 the map pill's mesh status always said "Mesh: no radios heard yet" with a radio connected; a one-shot node iterator was read twice; `MeshSnapshot.nodes` is now `ReadonlyMap`); #167 at 59ce6f0 (#165 and #166 each passed alone but broke main typecheck together; screenshot test fixed). **Lesson:** merging two green PRs back to back can still break main; update the second from main and let CI rerun before merging when both touch the same types. GitHub Actions lagged ~15 min around 01:00 UTC.
- 2026-12-04 **First tablet screenshots (run 47243520730):** board shows the Android taskbar with third-party icons, and its map isn't fitted to the property (no line or stands, a hunter cut off at the edge); the pack row repeats "Club map". **Done** in #169 (below).
- 2026-12-04 ~03:00: **Merged:** #168 (STATUS); #169 at 038aa9a (board map draws the club's ground: property line, areas, stands, pack, framed to the property; tablet shots without the taskbar; one map pack wording, `mapPackMeta`); #170 at dafe7b3 (Map tab shows the club's open stands from the mesh; one rule, `openClubStands` in `app/src/checkin/placement.ts`, used by the Map tab, the board and the screenshot fixture). The open-stands follow-up, the tablet taskbar and the board framing are done.
- 2026-12-04 **Screenshot review 03:00 UTC (App screenshots run 47251874369 on main):** the tablet board has no taskbar, the property is framed with its line, and the pack reads "Downloaded Nov 14 · 1.9 MB". **Done (#172, #176):** (1) the open stand marker reads like an upload button and has no name; (2) club areas barely visible; (3) the tablet board's "Available stands" row is cut off at 1280x800. **Done (#177):** pictures back on the site's /features board and map pack sections (`site/scripts/images.py`).
- 2026-12-04 ~03:30–05:30: **Merged:** #171 (STATUS); #172 at f546c18 (board map: ladder-stand marker with its name, shared `LADDER_STAND_GLYPH`; visible club areas, casing + wash; available stands fit the tablet; stand and area names from zoom 13); #173 at 7f9dcd8 (screenshot script bundles for node again: `openStandOnMap` moved to `checkin/placement.ts`; a jest test bundles every workflow run-ts entry); #174 at 61596b0 (area outline dots as a symbol layer; the web reads `areaOutline`, `mapChrome.lines.area` removed).
- Lesson (2026-12-04): an App screenshots run broke after #172 because a script import pulled in React Native. The new runTsEntries test (#173) bundles every workflow run-ts entry for node and guards it.
- 2026-12-04 **Screenshot review 05:58 UTC (App screenshots run 47274150010):** done: the ladder stand is labelled "Big Oak Ladder", the areas are named and visible, and the tablet's Available stands row fits. **Done (#176):** the area outline dots did not render on Android (neither `line-dasharray` nor the #174 symbol layer drew them); #176 draws them as a circle layer over sampled edge points. **Done (#177):** the /features board and map pack pictures are restored (`site/scripts/images.py`).
- 2026-12-04 ~06:10–07:30: **Merged:** #175 (STATUS); #176 at 7281403 (club area dots as a circle layer over sampled edge points, `app/src/map/areaDots.ts`; dot image and symbol layer removed); #177 at b36ab08 (site: clubhouse board and map pack pictures back on /features; all 29 site images regenerated from App screenshots run 47281729820; `images.py` takes several artifact folders).
- 2026-12-04 **Screenshot review 06:58 UTC (App screenshots run 47281729820):** the area outline dots render in both themes and on the tablet board. With that, every 03:00 and 05:58 review item is done. Verified 07:34 UTC: /features on dev serves the board and map pack pictures (both 200).
- Lesson (2026-12-04): on the Android screenshot emulator (software GL), neither `line-dasharray` nor symbol icons rendered, but circle layers do. Prefer circle, fill and line layers for map chrome that must show in screenshots.
- 2026-12-04 ~07:50–09:10: **Merged:** #178 (STATUS); #179 at f047e6f (mesh ids for stands and areas made offline: one rule in `packages/shared/src/meshIds.ts`, counted ids 1 to 2^31−1, derived ids (FNV-1a of the UUID) 2^31 to 2^32−1; the club API keeps the first claim via `MESHCLAIM` guard items; refused edits are no longer dropped but show as notes: `refused_club_edits`, migration 16, `RefusedEdits`, `refusalWords`); #180 at 86f1f07 (a check-in is re-sent once when a stand's mesh id is renumbered after a collision, `CheckInController.renumber`; refused renames show a note; SPEC line on the mesh id ranges); #181 at 4afcdcb (**SAFETY**, see below).
- 2026-12-04 **SAFETY fix (#181, 4afcdcb):** every club sync (app open, the Sync button, any admin edit) rebuilt the radio services. That lost:
  - an Ask for a Hand in progress and its retries
  - the board's heard check-ins
  - "Still out?" prompts and alerts
  - receipt rate limits and chat delivery tracking

  `RadioServices.setClub()` now applies a reload of the same club in place. Services are rebuilt only on a new radio link or a `clubLinkKey()` change.
- Lesson (2026-12-04): a reload must never rebuild safety services. New provider-level tests in `clubReload.test.tsx` guard this.
- 2026-12-04 **Device checks needed (iOS and Android)** for #179–#181:
  - Add a stand in airplane mode and check in at it.
  - Two phones each add a stand offline: the ids must be distinct after sync.
  - A forced id collision is re-announced once.
  - Demote an admin who has queued edits: a note appears and VoiceOver/TalkBack read it.
  - A refused rename shows a note.
  - Start an Ask for a Hand, then sync from the Club tab: it stays active and retrying.
  - With another hunter checked in, sync: the board keeps them.
  - Syncing while checked in keeps the check-in and location sharing.
- 2026-12-04 **Open questions (conservative choices made, not blocking):** a check-in naming a stand this phone hasn't synced yet shows with no name; refusal notes have no badge and no expiry.
- 2026-12-04 **Waiting on:** the UI Director re-review (requested 00:35 UTC) and the UAT retest (requested 00:35 UTC); no replies as of 09:04 UTC.
- 2026-12-04 ~09:20–10:10: **Merged:** #182 (STATUS); #183 at 7767d8b (**SAFETY**, see below); #184 at 9d919f1 (**SAFETY**, see below).
- 2026-12-04 **SAFETY: safety state persisted (#183, 7767d8b).** The hunter's own check-in, an unseen Ask for a Hand, "Still out?" and the board's heard check-ins are now kept in SQLite (core `safetyStore.ts`: `SafetyStore`/`SafetyKeeper`; app migration 17 `safety_state`). They survive:
  - an OS relaunch
  - forget and re-pair
  - a club switch or sign-out

  A BLE drop and reconnect to the same radio was already fine. Shared test harness: `app/src/test-utils/radioPhones.tsx`.
- 2026-12-04 **SAFETY: other hunters' Ask for a Hand kept until closed (#184, 9d919f1).** Incoming help alerts survive relaunch and re-pair (core `HelpInbox`) and are never receipted twice. Unclosed help alerts no longer expire after an hour. Shared constant `KEPT_SAFETY_RECORDS` = 64.
- 2026-12-04 **Conservative choices (#183, #184):**
  - Only an unseen own Ask for a Hand is restored, however old.
  - A restored check-in is not re-sent.
  - A restored alert is never receipted again.
- 2026-12-04 **Device checks needed (iOS and Android)** for #183 and #184 (add to the #179–#181 list above):
  - iOS BLE state restoration relaunch: the SQLite state comes back and the Ask for a Hand resumes. Retries and "Still out?" timing while backgrounded.
  - Android foreground service on a relaunch with the radio out of range.
  - A radio reboot during an Ask for a Hand.
  - Forget and re-pair after GATT 133 or a lost bond.
  - Force-quit with another hunter's unclosed alert: it returns with the same place and time, and only one "Seen by" is sent.
  - A closed alert does not return.
  - An unseen alert left for more than an hour stays full-screen.
- 2026-12-04 **Waiting on (owner questions, protocol/SPEC changes; ask in the 13:00 status email):**
  1. Add a `HelpResolved` app message, sent on "I'm OK, stop asking", so other phones clear the sender's Ask for a Hand. Today nothing on the air says the sender stopped, so receivers keep the alert until they close it.
  2. Switching radios mid-hunt: other phones keep the old radio's check-in, and a check-out from the new radio doesn't clear it, which can raise a false overdue alert. Needs a protocol decision, for example a check-in keyed by hunter rather than by radio node.
- 2026-12-04 **Waiting on:** the UI Director re-review and the UAT retest; both replied at 15:04 UTC (rows in the UAT and UI review table).
- 2026-12-04 ~15:35: **Merged:** #186 (STATUS); #187 at 3ed0e9b (UAT polish: Layers opens with focus on the chosen basemap through the shared `focusChosenRadio` in packages/ui, used by every Sheet, Dialog and Popover; the focus ring is distinct from the chosen ring (`BASEMAP_FOCUS`); the loading placeholder keeps the page gutters, with one source in `PAGE_GUTTER_X`/`PAGE_GUTTERS`; web tests 312 → 321, ui 44 → 46).
- 2026-12-04 15:40 **Active (2 workers):** app-club-checkin (UI Director MF1 Club tab as a list, no "Sign in" for a signed-in user; MF2 one slide control in the check-in sheet, real stand name); web-shoulds-1204 (SF4 cached data first on admin pages, SF5 Export always shown, SF6 area outline as geometric dashes with a halo and fill, SF7 shared empty state).
- Correction (2026-12-04): the 00:35 note to the UI Director said every Must Fix was live; MF8 (CSP check in CI) is not, because it waits on the owner (ci-csp-check). Name exceptions explicitly in future notes.
- 2026-12-04 ~16:15–16:40: **Merged:** #188 (STATUS); #189 at ac8d774 (UI Director MF1 and MF2. Club tab as a list: club header, grouped rows via `ListGroup` in app/src/ui, no Party subtitle, no "Sign in" for a signed-in user, and screenshot mode signs its sample admin in. Check-in sheet: one slide control at a time (`isNewPlacement`), the real stand name or "Not at a stand", check-in and check-out calls unchanged; app tests 1056 → 1070); #190 at bc7ba6c (SF4 cached data first through the shared `useAsync` cache, session storage keyed to the account and cleared on sign-out; SF5 Export always shown, disabled with a reason; SF7 shared `EmptyState` placement="page" with steps; SF6 area outline as a 2 px violet `#8A4FE0` dashed line with halo and 12% fill, dashes as geometry (`edgeDashes` in packages/shared), `areaDots` removed).
- 2026-12-04 **Verified:** App screenshots run 47373391422 (#189): Club tab list and the single "Slide to check out" with "Big Oak Ladder". Run 47377563059 (#190): dashed violet area outlines render on the phone map and the tablet board (emulator). Deploy dev green at bc7ba6c. #187 is live on dev, and UAT retest was requested 15:55.
- 2026-12-04 **Blocked (owner):** the Gmail connector refuses file attachments here, so the MF1/MF2 screenshots weren't sent to the UI Director. I asked the owner how to send them. Waiting on: UI Director confirmation of the violet area colour. UAT retest of #187 and #190 passed at 19:02.
- 2026-12-04 **Daily status email sent 13:05 UTC** (msg 1a24128619f664d5): merged #155–#185, the three safety fixes, the phone checks needed, and owner questions (HelpResolved message, radio switch mid-hunt, CI Playwright, Inter/14px, D1–D5, iPhone/TestFlight/Android, Stripe/support email/domain, Stands "checked in" feed). #185 merged 10:26 UTC; no unblocked backlog, no workers running.
- 2026-12-03 **Emails sent:** redesign plan reply to the UI Director ~03:10 (phases, open decisions, pins, four CLAUDE.md rule conflicts asked of the owner); daily status 13:05; design mockups to the user (#143); reply to the UI Director's plan acceptance 15:08; UAT retest reply 16:12; Phase 1 deploy notice 17:10; Phase 2 notice and 4 JPGs to the UI Director 19:30 (msg 1a23d63587777fda); UAT reply with the #150 retest request 20:05; Phase 4 notice to the UI Director 19:59 (msg 1a23d7dbe2ce7464); Phase 3 notice to the UI Director 20:49 (msg 1a23dabc4561a6ac); UAT retest request for Phase 3 and the site 20:49 (msg 1a23dabcc3541f5f). The Phase 1a worker launch was first denied by the permission classifier; the user then confirmed the redesign directly (~13:10).
- Lesson (2026-12-03): the UAT 12-03 00:17 retest was missed until 16:10 because the thread preview (THREAD_VIEW_SUMMARY) was stale. Always check messageCount with `get_thread` METADATA_ONLY.
- Backlog (app editing, after #134): a mesh id for stands created offline (**done**, #179, #180); a UI message for refused edits (**done**, #179, #180); device checks of the mesh id and refused-edit work (**open**, see the 2026-12-04 list above); device checks of handle drag versus map pan and the Android keyboard. Per SPEC line 140.
- Backlog (needs owner or SPEC decision): the Stands page "Checked in · name" status needs a backend feed; check-ins are mesh-only.
- Check the Actions free-tier minutes now that `app-screenshots.yml` runs on push (#131).
- All workers paused 15:15 UTC (remaining work waits on owner: GitHub dev env/variable, Stripe, Apple Team ID/Android fingerprints, field test).
- Was in progress: M12 app side (onboarding worker); map packs #41 backend → app (club-data); #41 review then web Map packs admin (web).

- After #4 and #5: HarvestSex single source = SQL enum → @huntclub/shared → mesh derives wire codes (assigned to the schema worker).
- After #6: move sunrise/sunset and freshness thresholds from app/src/map into packages/core if core needs them (DRY).

- After mesh client merges: app DB migrations (TS strings) should interpolate check-in modes, `MAX_TEXT_CHARS` and other constants from `@huntclub/mesh` instead of literals (DRY).
- Tab icon set (dependency choice).
- `messages` table needs recipient/group column before chat (M7).

- 2026-12-05 **Daily status email sent 13:35 UTC** (msg 1a2466a60a10e555): merged #186–#192 (UAT retest passed); nothing in progress; blocked on the owner for how to get the screenshots to the UI Director (link, inline image or owner forward) and the CI Playwright OK for MF8; the 12-04 owner questions are still open. No email, PRs or workers 01:34–13:34 UTC.

- 2026-12-05 15:35 **Merged:** #193 (STATUS), #194 (map layers brief), #195 (map layers PR1: catalog and picker), #196 (app screenshots), #197 (map layers PR2: hillshade, water, contours, roads, Hybrid). **Active workers:** map-layers-pr3 (PAD-US public land + legend + UAT polish), dm-shared-shapes (owner request 15:15: pins, lines and areas in private chats over the mesh, shown only to the two members). **Owner questions:** D1–D7 (email 1a246bced8a7d864), MF8 Playwright, Inter/14 px.

- 2026-12-05 16:50 **Merged:** #198 (iOS: EAS project ID, Expo owner, App Store Connect app ID and Team ID; opened by a Cursor agent, Cursor footer removed from the PR body before merge), #199 (STATUS), #200 (owner request: share pins, lines and areas in direct messages over the mesh; `AppMessageType.SharedShape = 8`, 35 points max, conversation-scoped map overlay, never on the club map), #201 (map layers PR3: PAD-US public land, on-map legend, UAT polish 1–4), #202 (public land in our own colour-blind-safe palette via `dynamicLayers`, min CIEDE2000 21.0 across deutan/protan/tritan; folded legend chip; screenshot and audit states for chat shapes and layers). **TestFlight:** Apple sent a "test Hunt Club Mesh" invite at about 15:55 UTC, so an iOS build is on TestFlight. **No workers running.** **Blocked on the owner:** D1 (NAIP imagery in club packs), D2 (parcels/owners, which states), D3–D7 (email 1a246bced8a7d864), MF8 Playwright in CI, Inter/14 px. **Known gaps:** shared shapes and contour/road export tiles are not yet checked on real radios or devices; with the public-land legend open, map chrome is over 25% on web at 390 (folded is 16.4%).

- 2026-12-05 17:35 **Merged (owner TestFlight reports, iPhone):**
  - #204: location waited for no GPS fix and showed a false "Location is off".
  - #205: a signed-in admin's clubs never synced to a fresh phone, so "Edit club map" was hidden; the admin's radio key now comes from `GET /clubs/:id/secret`.
  - #206: "Scan a QR code" on the Club tab after onboarding.
  - #207: web admin deletes reverted on slow signal; the whole shape can now be moved ("Move shape to the cross", handle) and there is Start over.
  - #208: radio battery ignored TELEMETRY_APP and showed unknown as 0%.
  - #209: iOS 26 full-screen swipe-back stole Slide to check in.

  **Open:** #210 (always-on north compass; Find me becomes Reset the map; waiting on CI).

  **UX journey audit:** docs/research/ux-journeys-2026-12-05.md (8 work packages).
  - WP1 (background alerts: no local notification was ever posted) is with worker background-alerts.
  - WP6 (web invites, full-screen and printable Club QR) is with worker web-invites.
  - WP4 starts after #210; then WP3, WP2, WP5, WP7, and WP8 last.

  **Owner questions (chat):**
  - Delete the property line outright, or redraw only (schema has no clear).
  - Should members get the radio key on sign-in (today admin-only).
  - Free hunters drawing their own property line.
  - Audit O1–O8: word labels; Solo private channel or block check-in without a party (privacy: may check in on the public channel); Club QR in the app; who can make the board; alert sound and interruption level; strangers in Direct; location-sharing setting; "radio key" wording on the web.
  - Stripe test-mode setup list sent in chat (club payments stay on the web; no in-app purchase).

  **Known gaps:**
  - The app editor cannot delete a stand.
  - Members who sign in without scanning get no club radio channel.
  - No leave-party in the app.
  - The AWS credentials in this session are invalid (couldn't read the dev table).

- 2026-12-05 18:35 **Merged:**
  - #212: background notifications for Ask for a Hand, overdue, Still out? and chat; chat unread badge.
  - #213: web invites, admin-only; first-hunters to-do; full-screen and printable Club QR; active invites.
  - #214: map opens on you or your ground; Change mode wording; tappable Out now; no-signal hint; Pair your radio on the pill.
  - #215: Your party section (start, members with battery, leave, leave-and-join).
  - #216: shared Pair your radio block; Bluetooth permission fixes.
  - #217: app editor can delete a stand; Delete reachable at half height.

  **Open:** #218 (Club tab Invite hunters and Web admin rows, offline Members list with migration 20, Join <club>); waiting on CI.

  **Owner:**
  - Told #212 merged so a TestFlight build can be started.
  - The coordinator cannot dispatch the TestFlight workflow (refused).
  - Created a Stripe test restricted key; Grok Bot Request #13 sent.

  **O2 finding (code, not yet on a radio):** with no party and no club, check-ins, Ask for a Hand and overdue alerts go out on channel 0, which on a stock radio is LongFast with the public default key:
  - packages/core/src/checkIn.ts:154
  - help.ts:193
  - overdue.ts:383
  - radio.ts:78
  - RadioServices.ts:331

  Recommended: put the Solo channel on at pairing. Waiting on the owner.

  **Other owner questions:**
  - `expo-location` dependency (iOS cold-start dot).
  - Chat notifications on or off.
  - Members get the radio key on sign-in?
  - Delete the property line outright?
  - Word labels (O1).
  - Board and in-app Club QR (O3, O4).
  - Alert sound (O5).
  - Stripe prices and Customer portal.
  - Start WP8?

- 2026-12-05 evening **Merged:**
  - #218: Club tab Invite hunters and Web admin rows, offline Members list, Join <club>.
  - #219: STATUS.
  - #220 at bbfb731: dev Stripe test prices (club_standard month and year) in infra/config/dev.ts, one plan id `CLUB_STANDARD_PLAN_ID` in club-data. Deploy dev succeeded.
  - #221 at 82b50c5: UAT 12-05 polish: public land legend head on the HUD (`mapChrome.legend.head`), Club QR sheet opens at the top on the club name (`INITIAL_FOCUS`) and the code fits the window, no ring or tooltip after a tap close (`QUIET_FOCUS`).
  - #222 at 077fbcf: "Find your land": place labels overlay over imagery, address and town search, the editor opens on you or a Find your land prompt.
  - #223 at 9143b5f: "iOS crash": error boundaries, a local error log, opt-out Sentry crash reports with a shared scrubber.
  - #224 at 5f1dcd4: STATUS and DESIGN legend and focus fixes.
  - #225 at 519526a: club invites: the phone says why a join was refused (expired, used up, revoked, plan off, club full), invites need an active club plan (`club_inactive`), shared `goBackOr` sends Sign in back to the Club tab, universal links for /join (iOS associatedDomains, Android autoVerify). The AASA file is live on dev and returns 200.
  - #226 at 65d81aa: stands: hold or right-click to move, with Undo, and a Move / Edit / Delete menu (app and web, club admins, offline in the app).
  - #227 at 144aaea: compass redesign: a cell of the icon group with a two-toned needle (red north) under a typeset Archivo N.
  - #228 at 76c2662: direct messages: request the peer public key (firmware 2.5+ PKI), "Delivered" on the destination's ack, plain-words failures with Try again.

  **Owner bug reports (2026-12-05), all fixed:**
  - Second phone couldn't join the club: fixed in #225.
  - DMs don't work: fixed in #228.
  - North button looks off: fixed in #227.
  - Long-hold a stand to move it: done in #226.

  **Next build:** all fixes are on main. The owner builds TestFlight 0.1.0 (5). Before testing invites, the owner must start the club plan trial in Billing (invites now need an active plan).

  **Blocker / incident (2026-12-05):** TestFlight 0.1.0 (4) shipped 2026-12-05 and crashed on the owner's iPhone (SIGABRT): an uncaught JS error tore down the app because there was no error boundary. Fixed in #223 (merged). Sentry approved by the owner 2026-12-05; the owner must do the Sentry setup in docs/IOS_BUILD.md.

  **Open owner decisions:**
  - D1: NAIP higher-resolution imagery in club packs (recommended). Also: was the blurry imagery seen online or offline (from a saved pack)?
  - D2: parcels and owners: which states and counties.
  - expo-haptics for the stand pickup buzz (#226 ships without haptics; not in SPEC).
  - Hold-to-move on the main Map tab as well (today: the club map editor and web My club).
  - Sentry account setup (docs/IOS_BUILD.md).
  - Still open from above: D3–D7 (email 1a246bced8a7d864), MF8 Playwright in CI, Inter/14 px, O2 Solo channel at pairing, the other owner questions in the 18:35 entry, and the 12-04 HelpResolved and radio-switch protocol questions.

  **Follow-ups:**
  - Android app links: `infra/config/dev.ts` needs the app signing SHA-256 fingerprints for assetlinks.json.
  - The red-light theme isn't built (WP7).
  - A resent DM can show twice on the receiver.
  - The DM failure reason isn't saved across an app restart.
  - The `mapChrome.ts` legend doc comment is stale ("no box, 13 px on the map halo").
  - Search result ranking (after #222).

- 2026-12-06 **Merged:**
  - #230: direct messages follow-ups: Try again reuses the packet id (no double DM on the receiver), the failure reason survives an app restart.
  - #231: place search ranking: exact, prefix, then contains; towns before counties and states; nearer and larger first.
  - #232: WP7 settings: Advanced radio screen, red-light night mode, text size up to 200%.

  **Verified by UAT (retest of #220–#228, 2026-12-05):** Request #13's Stripe test Checkout works: the club plan trial runs through 2026-12-19 and the webhook landed. 0 Blocker, 0 Major, 0 Minor, 2 Polish (rows in the UAT and UI review table).

  **Build:** TestFlight 0.1.0 (6) is available.

  **In progress:** branch `uat-1206-polish` (no PR yet): the two Polish items. The shared tooltip opens on hover only for a mouse on a device that hovers and never after a touch (`packages/ui/src/lib/hover.ts`); the web's street address search goes through a new club API route `GET /clubs/:clubId/geocode?q=` (members only, Census `onelineaddress`, `{label, lat, lon}` only, 6 s timeout, private one-day caching, address never logged). Also fixes `looksLikeAddress` for numbered streets ("2101 6th St") and "6th" in mixed case. The app still asks the Census itself.

- 2026-12-06 **Merged:**
  - #233 at 8a8caf8: UAT polish: the tooltip no longer opens after a touch; the web street address search goes through a signed-in geocode route.
  - #234 at 15f2dc0: club roster: dropped clubs show "not on roster", names sync only to your own clubs, rescans record the invite, a member role never deletes the admin key.
  - #235 at 0d1e514: map layer ids: fixes "`id` cannot be changed" when switching Topo/Aerial.
  - #236 at cebb943: hunt radio profile: settings written safely and verified; location shared only while checked in.

  **Owner field reports, all fixed:**
  - Radios renamed but can't send, not CLIENT, don't discover each other: fixed in #236.
  - No location after check-in: fixed in #236.
  - Map "screen stopped": fixed in #235.
  - Join error and Member badge: fixed in #234.

  **Grok Bot Request #14 (read-only, done):** there are two dev clubs named "UAT Test Club":
  - A `04f40d22…`: admin +uitest, active plan to 2027-02-10, members uitest (admin) and Kelsey Jones (member, joined 2026-12-05 6:46 PM CT).
  - B `045585cf…`: admin +huntclubuat, trialing to 2026-12-19.
  - No repair is needed.
  - Follow-up: rename one of them. Needs the owner's OK; don't delete it.

  **Owner decision D3:** move the maps to MapLibre (UI Director, 2026-12-05 7:54 PM CT). maplibre-gl is approved.
  - Styles: Hunt Hybrid (the default), Hunt Topo, Night Scout and 3D tilt.
  - Sources: USGS imagery, AWS terrarium DEM, OpenFreeMap. Esri, Mapbox, MapTiler, Google and OSM raster are banned.
  - Phase 1 is in progress on branch `maplibre-phase1`. Contours come after the pipeline dependencies are approved.

  **Next build:** TestFlight 0.1.0 (7) is ready to build, with #233–#236. Build 6 is available.

  **Field audit 2026-12-06 (owner summary). Queued work packages:**
  - WP-B: club stand and area names, and occupancy, on mesh views.
  - WP-C: duplicate club names and the R8 radio club choice.
  - WP-E: Ask for a Hand "Delivered to" vs "Seen by". Needs the owner. Recommended: "Delivered to" on the auto receipt, "Seen by" when opened, and re-send until then.
  - WP-F: stand list freshness.
  - WP-G: iOS background device test.

  Also found:
  - The check-in is sent only once; overdue alerts depend on it.
  - Double Stripe subscriptions can overwrite the club status.

  **Open owner questions:**
  - WP-E: "Delivered to" vs "Seen by" for Ask for a Hand (recommendation above).
  - Rename one of the two "UAT Test Club" dev clubs (Request #14).
  - Still open from the 2026-12-05 entries: D1, D2, D4–D7 (email 1a246bced8a7d864), MF8 Playwright in CI, Inter/14 px, O2 Solo channel at pairing, expo-haptics, hold-to-move on the Map tab, Sentry account setup, the other owner questions in the 18:35 entry, and the 12-04 HelpResolved and radio-switch protocol questions.

- 2026-12-06 (03:40 UTC) **Merged:**
  - #238: MapLibre phase 1. One shared style catalog (`packages/shared/src/mapStyle.ts`) for the web and the app: Hunt Hybrid (the default), Hunt Topo, Night Scout (automatic in dark mode) and red light. The web runs on maplibre-gl 6.19.0 and the old tile renderer is removed. Thumbnails are real renders. Attribution: "USGS, © OpenMapTiles © OSM contributors". Sent to the UI Director in the map thread.
  - #239: WP-B. Club stand and area names and occupancy on every mesh view. A taken stand can't be picked. Our check-in is no longer re-sent. Cards go to the thread of the channel they came on. "Delivered to N of M" in a club counts the radios heard on that channel in the last hour (`ChannelHeard`).

  **WP-D:** R9 was already fixed in #236, so no change was needed. C3 waits on O5.

  **Build:** TestFlight 0.1.0 (7) is available (#233–#236). The next build gets #238 onwards.

  **In progress:**
  - WP-C, branch `wp-c-club-identity`, PR open and merging after #239. R8: the radio club is chosen by club id (migration 23, `app_state.radio_club_id`), with QR links kept per club. R7 gate: a club member without the Club QR can't start a party (`club-channels-missing`), so a party can't overwrite the club's channel 0.
  - Double Stripe subscriptions: branch `stripe-one-subscription`.

  **Next:** WP-F after WP-C merges, then WP-G (device test, needs the owner's phones).

  **Owner questions (new):** approve the contour build tools (GDAL, tippecanoe, go-pmtiles, optional planetiler; build machine only, about $10–20 per US build and about $1 a month on S3), and D4 (our CloudFront serving free users). The P1 invite flow needs a retest on the second phone.

- 2026-12-06 (05:40 UTC) **Merged:**
  - #240: WP-C. Clubs are identified by id, not name (R8, migration 23). A club member without the Club QR can't start a party (R7).
  - #242: Billing follows one Stripe subscription per club, and Checkout refuses a second (409).
  - #243: WP-F. The stand list stays fresh: a `StandListVersion` mesh nudge after club edits, and a sync on return (at most every 5 minutes).
  - #244: MapLibre phase 2. 3D tilt on Hunt Hybrid on the web (pitch 60, exaggeration 1.5, sky and fog). Club features are MapLibre layers while tilted. Fixed the flat web map rendering 0 px tall after #238.
  - #245: the web credit line uses the short form at narrow widths; club pack tile zooms are fixed (`tileZoomOf`).

  The dev deploy of 192651a succeeded. The UI Director was told that phases 1 and 2 are on dev.

  **Build:** TestFlight 0.1.0 (8) is ready for the owner to build (#238–#245). Retest on the second phone: invite and join, DMs, location after check-in, the new maps, and airplane mode with a club pack.

  **In progress:**
  - `shoot-clean`: make shoot.ts pass. The demo's Topo pack has no archive, and an axe critical on the Layers trigger.
  - `web-one-engine`: club features on the flat web map move into MapLibre and the SVG overlay is removed.

  **Owner questions (new):** should a returning club get a new free trial at Checkout? Recommended: no.

- 2026-12-06 (06:50 UTC) **Merged:**
  - #247: missing map packs return a clean 404 on the kit server; the opacity steps are an accessible `Segmented` radio group (axe critical fixed).
  - #248: the web map draws club features with one engine (MapLibre, flat and tilted). The SVG overlay is removed.
  - #249: shoot.ts double-tap check uses timed touch events (it was the test's timing; max zoom 19 is unchanged).

  `web/scripts/shoot.ts` now exits 0 with no CSP violations or serious/critical axe issues. Two checks are flaky: the network-idle wait on the public-land shots, and one sign-in map pane check.

  **Workers:** none running. Every remaining item needs the owner: contour tools, D4, a returning club's trial, WP-E wording, renaming the duplicate club, the WP-G iOS device test, and the build 8 retest.

- 2026-12-06 13:05 UTC: daily owner status email sent ("Hunt Club Mesh status — 2026-12-06"). It covers #230 to #250, says build 8 is ready, and lists the open questions. The next one is due 2026-12-07 at the first check-in at or after 13:00 UTC.

- 2026-12-06 13:31–14:10 UTC **UI Director on-screen review of MapLibre (dev df0a1fe): NOT HAPPY.** Findings are in the UAT and UI review table. Two workers started: `uidir-styles` (defaults, credit, theme, sky and fog) and `uidir-picker` (picker toggles, public land CORS, fit on load, property line, picker layout).

  **Owner decisions (13:33 UTC, relayed by the UI Director):**
  - Contour build tools APPROVED: GDAL `gdal_contour` and tippecanoe. AWS terrarium DEM, then contours, then vector PMTiles. 40/200 ft, and 20/100 ft at z15 and up, with labels like 2,200'. Shipped as a hosted source and in club packs. Turn contours and hillshade on by default in Hybrid, Topo and Night Scout. Remove the raster `usgs-contours` once the vector contours land.
  - D4 APPROVED: free users may read map tiles from our own CloudFront. One host mirrors or proxies the aerial, DEM, vector, glyph and contour tiles. Tiles only: free users make no other backend calls. AWS changes go through the Grok Bot Request process.

  **Next:** the contour pipeline and a CloudFront tile mirror, after the two UI review branches.

- 2026-12-06 **Owner backlog (queued, not started):**
  1. **Map usability audit and fixes**, every map on the app and web. Drawing (property line, area, stand) opens on the whole US: open near the user's location, else the club property or last view. Add a 48 px "my location" button on every map (offline GPS, never shares location; sharing stays check-in only). Audit every map icon and label or replace the unclear ones. Owner's "mini map" still to be identified (the app main-screen map or another).
  2. **Unread messages go to the conversation**: tapping an unread notice or badge opens that club channel or DM at the first unread message; several unread conversations open a short list, newest first. App and web, offline.
  3. **Signal strength per person on the mesh**: bars from the last packet's SNR and RSSI, direct or relayed (hop count; relayed bars are the last hop), and last heard. Stock Meshtastic data only, free, offline, iOS and Android.

- 2026-12-06 afternoon **Merged:** #256 contours pipeline (GDAL, tippecanoe) and one CloudFront tile host `tiles.<domain>` (HuntClub-dev-Tiles; web CSP lists only it); #257 STATUS; #258 public land as our own PAD-US 4.1 vector PMTiles (export source removed); #259 maps round 2 (pitch 65, 48 px Fit property, credits info button, sage Topo, Night Scout ground, Hybrid roads, club overlays in the map style theme, tooltip after touch close, billing 409); #261 TileJSON copy written at deploy and `/planet` smoke check (the dev basemap was missing its vectors for about an hour after #256); #262 owner bugs: Ask for a Hand answers you can change (HelpReply type 9, HelpEnded type 10) and check-out that sticks (each phone remembers the last check-out); #263 native style validation for every app map style; #264 crash screens show an error code and Share error log.
- 2026-12-06 **Blocked on owner:** run Actions → Contours and Public land (main, regions `alabama,dev-clubs`, version `2026-12-06`); the coordinator token can't dispatch workflows (403). Until then dev has no contours or public land, and the UI Director and UAT re-review waits.
- 2026-12-06 **TestFlight 0.1.0 (9)** (17:28 UTC, likely without #262) shows the app-level crash screen ("The app stopped") on the owner's phone. Not reproduced in jest: the root boundary catches provider errors only, and the map style suspects are ruled out (#263). Waiting on the owner's error log (Settings → About → Error log), or the error code from the next build (#264).
- 2026-12-06 evening **Merged:** #266 STATUS (UAT 19:17 clean pass); #267 a missing hosted archive (404) draws nothing quietly on the web map, and infra jest removes its synth output; #268 Ask for a Hand: HelpReply retried on the shared core `Retrier` (same packet id), and an ended request clears its notification and closes the heard sheet. #270 an unacked HelpReply is kept and resumed after a relaunch or relink (same packet id), and answering withdraws the help notification. #272 `HelpInbox.restore` merges a saved request with the live copy (latest answer per member, ended or seen from either side). #274 a request the asker ended before restore comes back ended, not dropped; the open list stays oldest first.
- 2026-12-07 **Merged:** #277 map picker thumbnails redrawn from the current styles (generator fixed to register pmtiles://, 3x sharp, new sample spot).
- 2026-12-07 evening to 2026-12-08 **Owner direction (chat):** "audit yourself and don't always wait": the coordinator drives the backlog and self-checks instead of waiting on Grok Bot or owner answers; the owner allows more than 2 workers when asked ("trigger a couple workers"). Backlog go-ahead given. Map data: build on GitHub (the repo is public, so runners are free), automatically, Alabama + dev clubs only (stay free; lower 48 prepared but off); turn the push trigger off once the archives exist. New features: several properties per club, zones inside properties, club location policy (admin sets Exact location or Zone only; under Exact nobody can pick zone only; under Zone only any hunter may still show exact). Coordinator decision: Ask for a Hand always shares the asker's exact location while open.
- 2026-12-08 **Merged:** #280 SPEC properties, zones and location privacy (milestones 15–17; open owner questions in docs/research/properties-zones-privacy-2026-12-08.md); #281 unread opens the first unread message (tab, segments, notifications); #282 crash fixes: check-in renumber and overdue alert before the radio has a node number (reproduced; likely but unproven build 9 cause), tolerant safety restore (`parseSafetySnapshot`); #283 maps: open near you or club ground (`mapOpening`), Find me on every interactive map, labeled draw tools, corner dot on the cross (camera centre from bounds; dots as a circle layer). **Ready for TestFlight build 11.** **Open:** #284 automatic contours/public land build (public land CI fails: ScienceBase moved its PAD-US downloads; worker fixing). **In progress:** signal strength per person; Milestone 15 properties. A one-off Android NDK download flake failed CI on main at 01:51 (next run green).
- 2026-12-08 **Merged:** #286 signal strength per person (SNR/RSSI thresholds in `packages/mesh/src/signal.ts`, Check signal as a stock traceroute at most one per 30 s, PersonSignal on party rows, club members and Out now; offline, both platforms); #287 public land upload step runs from `infra`; #288 Milestone 15 properties (up to 20 per club, PROPERTY# items with lazy migration of the old boundary, a map pack per property, app and web editors); #289 tiles: hosted contours (Alabama plus the dev clubs, about 471 MB) and public land (PAD-US 4.0, 2.7 MB) verified on the map at Cheaha, automatic build off (pull requests and manual runs only), picker thumbnails regenerated with contours; #290 Milestone 16 zones (areas become named zones of a property, `/zones` with `/areas` kept for old apps, SQLite migration 26). **TestFlight build 11** carries #281–#290. **In progress:** Milestone 17 location privacy (worker on `privacy`). **Owner questions sent 2026-12-08** (proceeding on the defaults in the Decisions log): new-club default, stands under Zone only, an overdue hunter under Zone only, property cap, app-version gate for Zone only, background location for zone updates, parties and the club policy.
- 2026-12-08 **Follow-ups:** clean up a deleted property's pack files in S3 (**done**, #292); rename the design tokens from area to zone (**done**, #296); legal and site wording for zones and privacy (**done**, #300); web draw bar labels on touch tablets (**done**, #294).
- 2026-12-08 **Merged (since #291):**
  - #292 at 3edaa6a: deleting a property removes its map pack files from S3. The club API IAM change was deployed to dev OK.
  - #293 at 3777104: **Milestone 17 location privacy done** (club policy Exact or Zone only).
  - #294 at 960ec0c: web draw bar names every tool under its icon, Cancel in words.
  - #295 at 4c8ba2e: fake meshtasticd sim: a radio reboot closes the framed connection.
  - #296 at ca6b43c: design tokens renamed from area to zone (`zoneOutline`, `labels.zone`, `zoneLabel`).
  - #297 at 2c3b69f: harvest shares send only the zone under Zone only, with Add exact spot.
  - #298 at 0a7d596: web row names hold their visible label (WCAG 2.5.3); the flaky My club test waits for the club's data.
  - #299 at 0a7a92a: harvests keep the zone where they were logged (SQLite migration 28).
  - #300 at b7f32ba: site and legal wording for properties, zones and the club location policy.

  **In progress:** `web-pages-race` (web page load races), `perm-copy` (one source for the permission explanations), `site-shots` (site screenshots retake).

  **Follow-ups (new):**
  - The old pack files of properties deleted before #292 remain in S3.
  - `deleteClub` and `deleteMapPack` are not wired to any route yet; whoever wires them must pass `packFiles` and the S3 grants.
- 2026-12-08 **Merged (since #300):**
  - #301 at 300a537: web pages mark reloads busy; tests wait for loaded data (web page load races).
  - #302 at 1a22381: permission reasons have one source for the iOS prompt and the in-app explanation.
  - #303 at 85bfd22: STATUS (#292–#300, Milestone 17 done, follow-ups and legal review points).
  - #304 at b43cf9f: site pictures retaken with zones and location privacy. It also fixed the phone screenshot check, which had failed on main since properties shipped; confirmed green on main since #306.
  - #305 at 126d52d: an upright iPhone SE holds to the map chrome budget, with a 96px editor peek; the draw bar's count line is compact.
  - #306 at ed8986e: App screenshots add a Zone only club shot; its capture was verified.
  - #307 at 2d20fe6: a property deleted while its pack builds leaves no pack files.
  - #308 at cafb3b3: docs/DESIGN.md and docs/SPEC.md say zone where the product does.
  - #309 at 57b2da3 and #310 at 19b02a1: location privacy audit fixes (below).

  **Follow-ups done:** the pack build race (#307), iPhone SE in the web editor chrome budget (#305), DESIGN.md wording (#308). The two follow-ups above (old orphan pack files from before #292; `deleteClub` and `deleteMapPack` not wired to routes) stay open.

- 2026-12-08 **Location privacy audit (coordinator, proactive).** Found 6 issues, all fixed in #309 and #310:
  1. Check-out did not end an Ask for a Hand, so a later zone-only outing shared the exact location.
  2. Other phones' overdue alerts showed a zone-only hunter's exact pin.
  3. An overdue alert about another hunter sent the alerting phone's own GPS. This also affected Exact clubs.
  4. Failed precision writes were not retried, and a stale plan could win.
  5. The Ask for a Hand pin could be stale. It now sends at once with `pinAge` (field 23), and receivers keep the freshest pin.
  6. The legal text did not match the code.
- 2026-12-08 **Merged (since #311):**
  - #312 at f36facf: club API authz gaps. Zone only holds for every admission: appLevel is reported only by the member's own app and only goes up (admins can no longer set it); under Zone only an invite redeem, direct add or guest restore from an app that is behind is refused (`app_update_required`) without taking an invite use; a club cannot be created under Zone only; the switch and admissions cannot race (`behindAdmits`). A zone's propertyId must be the club's; a property turned back on checks its zones against its line; a refused property delete leaves its packs.
  - #313 at 6aedef7: Club QR under Zone only carries the channels as `zcs` (no `policy`), so released apps refuse the code and get no key. Current apps and the web join page read both forms; Exact links are unchanged byte for byte. SPEC documents the link format.
  - #314 at 55f1fa3: under Zone only a zone with a hunter in it is occupied, like a taken stand (owner decision 2026-12-08): its stands show taken with no name, and check-in there follows the taken-stand rule. On the move is never refused. Exact clubs and free parties are unchanged.
  - #315 at bd5ffe5: Reset club key on web (My club, Club QR codes) and in the app (Club tab), admins only. Switching to Zone only offers a reset (Reset key now / Not now). Members rescan the new Club QR; keys stay admin-only per SPEC.

  **Owner question answered:** stands under Zone only (occupied zone = taken), shipped in #314.

  **Follow-ups done:** reset the club key after switching to Zone only (#315), so radios that joined under Exact with an older app lose the channel. Still open: old orphan pack files from before #292; `deleteClub` and `deleteMapPack` not wired to routes.

- 2026-12-09 **Merged:** #326 at b686e5c: club API validation (7 bugs): per-param route schemas (Cognito subs as user ids), the open-plan check and seat limit on addMember and setMemberAccess (`club_full`), property, zone and stand writes refused with `club_inactive` while club features are frozen (`authorizeOpenClub`, `repository/openPlan.ts`), strict polygons and body size, an old app's boundary checked before writing, future invite dates, normalized initials.
- 2026-12-09 **In review:** #327 (`entitle-fix`), the three open suggestions from the sync audit: signed entitlement tokens (Ed25519, key in SSM, checked on the phone; the entitlement is open only while `openPlan` is), paid features follow the radio's club (not `firstPaid`), and a retryable `changed` 409 for a roster or harvest that changed under the write (every other 409 stays final). Merge waits on Request #15 (done) and the deploy.
- 2026-12-09 **Merged:** #328 at 7f268ff: location safety, from the safety and privacy self-audit (4 bugs): an Ask for a Hand shares the position it needs, one position freshness rule everywhere, and checking out ends your help requests. Clean in that audit: Ask for a Hand wording (never 911-like), no shooting hours, no paywall on mesh or safety, free users never call the backend, stands optional, iOS/Android parity, keys and channels Advanced-only.
- 2026-12-09 **Merged:** #330 at 77042ea: accessibility and map performance. Alerts scroll at 200% text and are announced once; map updates are paced to once a second and paused in the background, with the safety paths (Ask for a Hand, overdue alerts) untouched; the hand button has an "Ask" label under it.
- 2026-12-09 **Accessibility and battery audit (coordinator, proactive).** Found 4 bugs, all fixed in #330. Clean: contrast, state shown by colour alone, GPS use, timers, BLE, and labels.
- 2026-12-09 **Security audit (coordinator, proactive).** Found 2 bugs, fixed on branch `sec-fix` (not merged yet):
  1. Repeat free trials. Checkout always offered the 14-day trial, so a canceled club, or a new club, got a fresh one. Now the trial is once per club and once per account that created it: the club API marks the club and its creator when a Checkout starts with the trial (Stripe can't skip that step), and a club that has had any subscription gets none. A Checkout left unfinished keeps the trial for that same club. One account may create `CLUBS_PER_USER_MAX` (3) clubs; more is a final 409 `club_limit`. Web Billing words Checkout without a trial.
  2. A removed member could rejoin with an old invite. An admin's removal now writes a removal record; an invite made before it is refused with a final 403 `member_removed`, with plain words in the app and on the web. A newer invite, or an admin adding them back, works. Leaving on your own is not a removal.

  Also: Request #16 (a shorter Cognito access-token lifetime). Accepted as a risk: the web refresh token in localStorage, under the strict CSP. Clean: the Stripe webhook, API auth, invite codes, XSS, headers, the app's SecureStore, and secrets.
- 2026-12-09 **Merged:** #331 at a3e421b: security (the two audit bugs above): one free trial per club and per account that created it, `CLUBS_PER_USER_MAX` 3 clubs per account (`club_limit`), and a removed member can't rejoin with an invite made before the removal (`member_removed`).
- 2026-12-09 **Merged:** #332 at ae17528: UI Director re-review of #329. The first paint is the loading layout in index.html, built from `ShellSkeleton`; the CSP is unchanged. Below z12 only 400 ft contours; the Find me ring has an edge; a touch floor for inputs, selects, row links and chips. Deployed in Deploy dev run 190 at 17:58 UTC; awaiting the UI Director's on-screen check.
- 2026-12-09 **Merged:** #333 at 5114a58: offline self-audit, 5 bugs. Club packs are stored by pack id (iOS container path; migration 29). Area downloads resume after errors, with Retry. Club packs are checked for size and PMTiles header (`signatureProblem` in packages/pmtiles). Free-space check with a 200 MB margin, and leftover files cleaned up. The check-in start is clamped to the heard time (`onOurClock`, SENDER_CLOCK_SKEW_MS). Clean: an expired 15-min token offline doesn't sign out or wipe data, no field screen waits on the network, storage is capped, and sunrise and sunset survive time zone changes.
- 2026-12-09 **Merged:** #334 at 874d444: STATUS log of #332, #333 and the offline audit.
- 2026-12-09 **Merged:** #335 at 14538d1: mesh and Bluetooth self-audit. Fixed: (1) `BleTransport` never reconnected after Bluetooth went off and on (iOS dropped the pending connect); now an attempt generation, abandon on off, retry on on, `checkState` first; (2) `BleTransport.drain` re-reads data signalled during a failed read; (3) the `MeshClient` want_config_id timeout now measures silence in the config dump, so slow dumps finish. Audited OK: codec, dedup, hop limits, keys, send queue, permissions and background parity, logging.
- 2026-12-09 **Open follow-ups from the mesh audit (#335):** Android `RadioLinkService.kt` calls `startForeground` in `onStartCommand` with no try/catch (crash risk if the system refuses; guarded by `mayStartRadioService`; needs a Kotlin build to test). Three GATT 133s may show "Forget and re-pair" on a plain out-of-range timeout (documented behaviour; watch in UAT). The test fake emits no disconnect on Bluetooth off.
- 2026-12-09 **Next TestFlight build:** the app changes since build 12 are #327, #328, #330, #333, #335, #337, #338, #339, #341, #345, #348, #350, #351, #356, #357 and #358 (list updated 2026-12-10; device checks in Owner to-dos). The owner builds TestFlight 0.1.0 (13) and Android; after it is out, Grok Bot re-checks `entitlement_unsigned` in the logs (Request #15 follow-up).
- 2026-12-09 **Merged:** #336 at c108510 (STATUS log).
- 2026-12-09 **Merged:** #337 at 95d7a02: storage self-audit. `serializeTransactions` made the app's SQLite transactions take turns (replaced by `takeDatabaseTurns` in #348); overlapping transactions rolled each other back, so party text arriving during a club sync could be lost. Migrations 1-29, secrets and growth caps checked OK.
- 2026-12-09 **Merged:** #338 at b1aaff9: leaving a free party clears that party's check-ins, pins, Ask for a Hand, overdue state and party chat, and checks the hunter out first. Club data is untouched.
- 2026-12-09 **Merged:** #340 at 6dfcc53 (STATUS log).
- 2026-12-09 **Merged:** #341 at d563749: the last check-out is persisted in safety state, so overdue survives a relaunch; admin club keys and club join links are updated one at a time through the shared `takeTurns` (`packages/shared/src/turns.ts`), which the database queue also uses (`serializeTransactions` then, `takeDatabaseTurns` since #348).
- 2026-12-09 **Merged:** #342 at a53b2ab: UI Director Dec 9 round 3. The Billing skeleton matches the page (card tops equal at first paint, title and loaded: 121/473 at 375-390, 182/182 at 1280); first-paint.css is the only blocking CSS (local slow 3G first paint about 1650 to about 1410 ms); inputs and selects are 48 px on touch.
- 2026-12-09 **Merged:** #343 at 89b9bbd (STATUS log).
- 2026-12-09 **Merged:** #344 at b751f54: Billing and Stands and zones placeholders built from the page frames; superseded in part by #346 after the UI Director's rulings.
- 2026-12-09 **Merged:** #345 at 8174bb9: Night Scout darkens the club Topo pack at property zoom (palette `pack`, `imageryPaint`); the "N need you" chip and Today pill keep their drawn size with the whole 48 px hit area. UAT retest 2026-12-09 5:35 PM CT: FIXED in Chromium and WebKit.
- 2026-12-09 **Merged:** #346 at b478a4f: a per-club cached page shape (`web/src/clubShape.ts`) for Billing (plan, notice, offer) and Stands and zones (role, counts); alerts are back above the cards; no empty line on paid; a first visit draws no Billing cards; a metric-matched Archivo fallback font; first-paint.css 10.7 to 5.4 KB gzipped (budget 5.75 KB); local slow-3G first paint median 1.30 s. Deployed in Deploy dev run 199.
- 2026-12-10 **Merged:** #347 at 4156443 (STATUS: #343-#346 merged, UAT and UI review rows, open first-paint item).
- 2026-12-10 **Club API authz self-audit (branch `authz-audit`, no code change; logged in #352 at 050948c).** Fixed: none; no exploitable bug found. Clean: every route but GET /plans verifies a Cognito access token (pool, client ids, token_use); every club route checks the caller's active membership and role of the club in the path (keys are built only from UUID path params, so no cross-club reads or writes; non-members get 403 whether or not the club exists); role rules match SPEC (admins: club, location policy, roster, invites, places, map packs, billing, radio key; members and unexpired guests read; harvests by owner and share); removed members and expired guests are refused at once; radio keys go to admins only and are never logged; every write goes through the strict shared zod schemas with a 256 KB body cap; the Stripe webhook verifies the signature before any work and is limited by IAM to billing partitions; CORS allows only the web origin; errors carry codes, never internals. Open (decisions, low): (1) the Stripe webhook takes the plan from subscription metadata, not the price, so a plan change in the customer portal would not move the club's plan (only one plan today; map price to plan before a second one) **Done on branch `authz-hardening`**; (2) a removed member keeps the radio key until an admin resets it (SPEC accepts this; consider prompting a reset on removal); (3) map packs are public CloudFront URLs by unguessable id, so a removed member can still download them (public imagery); (4) the signed entitlement is not bound to a user, so a removed member's cached one lasts to paid-through + grace offline; (5) misconfigured Lambdas answer 503 naming the missing env vars to unauthenticated callers (tested on purpose); (6) hardening: the club API's IAM could deny writes to billing partitions and BatchWriteItem (only the service deletes clubs) **Done on branch `authz-hardening`**. Tests: club-data 196 and api 32 unit tests, infra handler tests, root typecheck and lint pass; the DynamoDB Local suites were not run here (starting DynamoDB Local was refused in this sandbox), CI runs them.
- 2026-12-10 **Merged:** #354 at df80dc9 (branch `authz-hardening`; Deploy dev run 203 green, smoke tests included): authz-audit items 1 and 6. (1) The Stripe webhook takes the plan and interval from the subscription item's price (`planForPrice` over the same `STRIPE_PRICES` config Checkout uses, now also on the webhook Lambda; `parseStripePrices` shared by both entries), so a portal plan change follows; an unknown price grants nothing (acknowledged as `ignored`, reason `unknown_price`, club state unchanged; the log has only event id, type and reason). (2) Club API IAM: BatchGetItem and BatchWriteItem dropped (no club API path uses them; `deleteClub` is service-only and no Lambda calls it), and a Deny on Put/Update/Delete/BatchWriteItem where `dynamodb:LeadingKeys` is a billing prefix (`SUBSCRIPTION#`, `STRIPE_EVENT#`); GetItem and ConditionCheckItem on them stay (getSubscription, entitlement, claimTrial, stillOpen). Every club-data method the club API calls was traced: none writes a billing key. Tests: api 35 and club-data 196 unit, infra 144, root typecheck and lint pass; the DynamoDB Local suites (incl. new webhook cases) were not run here (starting DynamoDB Local was refused in this sandbox), CI runs them.
- 2026-12-10 **Merged:** #348 at cb27568: plain database writes no longer join another transaction. `takeDatabaseTurns` replaces `serializeTransactions`: every statement on the shared expo-sqlite connection is queued through `takeTurns`; transactions run BEGIN/COMMIT/ROLLBACK on the connection's own statements and give their body a `tx` handle that refuses use after the transaction ends; a lint rule forbids `db` inside a `withTransactionAsync` body. `useAppDatabase`/`openAppDatabase` open it. 2164 app tests pass. Device check pending in TestFlight build 13.
- 2026-12-10 **Merged:** #349 at 9a6d628: Billing first-visit placeholder (branch `ui-first-visit`): a first visit with nothing cached draws the paid plan's shape instead of a blank content area. The UI Director signed off the web UI after it.
- 2026-12-10 **Resolved (UI Director, first paint):** the UI Director accepted #346 on dev and first-paint.css at 5.4 KB as is (no inline CSS, no CSP change). Their Should fix (Billing's first visit drew a blank content area for about 7 s on slow 3G) is on branch `ui-first-visit`: a first visit draws the paid plan's shape. The fallback font is not checked on a real iPhone or Android phone. A no-cache first load of Stands and zones may move once.
- 2026-12-10 **Merged:** #353 at 900f02e (branch `billing-alert-frame`; UI Director verified on screen 2026-12-10, see the UAT and UI review table): the UI Director signed off the web UI after #349. Their Nice to have 1: on a first visit (trial ending, past due) the alert's box is drawn whole in the frame the cards load, and only its icon and words fade in (none under reduced motion); before, the whole Alert faded from opacity 0, so its slot read empty for 50-150 ms. A test watches each DOM commit and finds the notice, unhidden, above the loaded cards in their first one. Nice to have 2 (trial line 20 px) not taken.
- 2026-12-09 **Merged:** #339 at c4caaac: a late OverdueAlert about an ended check-in no longer suppresses the new check-in's overdue alert; Ask for a Hand ends on leaving a free party, with a calm note; party chat notices are withdrawn on leave.
- 2026-12-10 **Merged:** #350 at e95ba12 (branch `party-leave-2`): the three leaving-a-party follow-ups.
  - Check-ins, check-outs and others' Ask for a Hand note the party they were heard in (`packages/core/src/heardIn.ts`; `PartyService.partyOf`: the party's id on its channel, else `NO_PARTY`).
  - At the start, once the saved party is back (`PartyService.restored`), anything heard in a party other than the current one does not come back and goes from the store, once and idempotently (`SafetyKeeper` `stale`, `heardOutsideParty`). Party chat said before the current party was joined goes too (all of it with no party; a 5 min clock margin), with its notices.
  - Data kept by an older build has no party noted. In a free party it goes if heard before the current party was joined, or always with no party now. In a club it stays.
  - Leaving a party inside a club now forgets only what was heard on the party's channel: check-ins, check-outs, Ask for a Hand and overdue alerts of party members outside the club. Club members send on the club channel, so their check-ins and Ask for a Hand are never dropped. Our check-in and Ask for a Hand went to the whole club, so they stay.
  - Leaving withdraws every party notice on the phone, read from the notification centre (`withdrawChatNotices`), not only those in the 200-message window.
- 2026-12-10 **Merged:** #351 at c515eb0 (branch `android-fgs`; Android CI build green, device check pending in build 13): `RadioLinkService` catches a refused `startForeground` (Android 12+ `ForegroundServiceStartNotAllowedException`, Android 14+ `ForegroundServiceTypeException`s, both `IllegalStateException`; `SecurityException` without Nearby devices), stops itself and reports `isRunning` false through `RadioService.isRunning`. `keptBackgroundLink` then starts it again when the app is back on screen, the same as a start refused at once; the link keeps working on screen, no new wording. iOS has no service (`bluetooth-central`), so nothing changes there. Manifest already declares `connectedDevice` and `FOREGROUND_SERVICE_CONNECTED_DEVICE`. Kotlin not compiled here (no Android SDK); CI's Android build on #351 is green. 2169 app tests pass.
- 2026-12-10 **Merged:** #355 at 2a3f6b1 (branch `rules-audit`): **CLAUDE.md product rules self-audit** of app, web, site and packages. Fixed (2): (1) store screenshot chat sample said "at first light" (`app/src/screenshot/sample.ts`), now "just after sunrise", and the screenshot chat test refuses shooting/first/last light; (2) web My club's no-club description named "the club radio channel" (`web/src/pages/MyClub.tsx`), now "the club radio", and the create-club test refuses channel/key/preset/region words on that page. Clean: no legal shooting hours anywhere (code, copy, site, map; existing tests in app, web, site); Ask for a Hand is gold with a hand everywhere, no SOS/Emergency/911/siren (911 only in SAFETY_NOTE and the terms), notifications default sound, never critical or time-sensitive; positions leave only while checked in (`LocationShare`, precision 0 on check-out) or while an Ask for a Hand is open (SPEC rule 7 and "Location privacy" override, consistent), harvest shares are explicit; radio words only in Advanced radio settings for members (Reset club key is admin-only per SPEC); free users call nothing of ours but the tile host (D4, approved 2026-12-08), every club API call is behind sign-in, the site makes no calls; no paywall on mesh, chat, Ask for a Hand or overdue (lapse freezes only the board, editor, invites and new map packs); logs carry no keys, bodies or coordinates (MeshClient logger meta only, Lambda `logLine` codes and names only, app crash log scrubbed); colours only in `packages/design` token sources (0 hard-coded outside), no text under 13 px, body 16 px, 48 px hit areas (existing tests). Open (decisions): (a) Ask for a Hand works while not checked in and then shares the exact location and sets the radio's position sharing on until it ends: SPEC allows it, but the iOS location permission text (`app/src/permissions/reasons.ts`) says location "stays on this phone unless you are checked in"; reword or confirm; (b) SPEC lines 23, 92 and 108 still say free users' maps come straight from USGS, while D4 lets free users read our tile host: update SPEC; (c) the app copy scan (`app/src/__tests__/copyScan.test.ts`) does not read shared copy shown in the app (`packages/shared` RESET_CLUB_KEY, legal text), so a radio word added there to a member screen would not be caught; (d) web uses the 13 px `text-small` token 55 times for hints, captions and table heads (UI_MIN_TEXT 13, body 16): confirm that secondary text may be 13 px; (e) basemap names use Noto Sans (OpenFreeMap glyphs), not Archivo, already an owner choice in `mapStyle.ts`. **(a)–(e) resolved 2026-12-10** (#356 at 051e9d7, branch `rules-followups`: a–c fixed, d–e decisions logged). Tests: all workspaces pass (app 2169), root typecheck and lint pass.
- 2026-12-10 **Merged:** #356 at 051e9d7 (branch `rules-followups`): **rules-audit open items (a)–(e) resolved** (permission text, Privacy text, SPEC tile host, wider copy scan). **The owner should read the reworded Privacy text before release** (Owner to-dos). (a) The location permission reason (`app/src/permissions/reasons.ts`, one source for the iOS Info.plist string via app.config.ts and the in-app explanation on iOS and Android) now says your party or club sees where you are only while you are checked in or while your Ask for a Hand is open; the Privacy text says the same. (b) SPEC rule 3, the architecture diagram and the cost table: free users' basemaps come straight from USGS and the other public servers, contours and public land from our tile host (D4), static CloudFront hosting of map tiles only (no account, no sign-in, no club API, no Lambda). (c) The app copy scan also reads `packages/shared` string literals (single-word code tags skipped), with an explicit allowlist by file and declaration, each with its reason (RESET_CLUB_KEY and ZONE_ONLY_RESET_PROMPT admin-only, the editor's keyboard arrow keys, never-shown validation and server/build errors); a second test keeps the allowlist from going stale. It found the Privacy text naming keys and an AWS region: now "Messages", "encrypted, so only your party or club can read them", "what your messages say, and the secrets that encrypt them, are never written to logs", "the club radio's encryption secret" and "their us-east-1 data centers". (d) and (e) are in the decisions log. Tests: app 2172, shared 557, web pages and shell, site pass; root typecheck and lint pass.
- 2026-12-10 **Merged:** #358 at c21afd0 (branch `notif-parity`): **offline-parity audit open item "chat notification importance" done.** Chat notices showed a banner on iOS (`active`) but not on Android (channel `chat` at DEFAULT). Android channels now follow the iOS presentation from the one table in `app/src/notifications/channels.ts`: an iOS `active` notice is an Android HIGH (heads-up) channel, default sound, `bypassDnd: false`, never MAX, no full-screen intent. Chat moves to a new id `chat-messages` (HIGH) because Android never raises a shipped channel's importance; the old `chat` id is listed in the row's `replaces` and deleted at setup, and the user-facing name stays "Chat" from the same row. The in-app chat on/off setting is unaffected; a user's per-channel Android settings for the old `chat` channel reset once. Ask for a Hand and overdue (with "Still out?", channel `party-alerts`) were already HIGH, matching iOS `active`, unchanged and calm. The radio link foreground service stays LOW and silent (`RadioLinkService.kt`, no iOS counterpart). No separate check-in channel exists. Tests: fakeNotifications gains `deleteNotificationChannelAsync`; channel tests check the iOS-to-Android mapping, default sound, no DND bypass and the `chat` migration. App 2173 tests, root typecheck and lint pass.
- 2026-12-10 **Merged:** #357 at 1b35bc3 (branch `offline-parity`): **app offline-first and iOS/Android parity self-audit.** Fixed (1, Major, parity): on iOS the keyboard covered a text field low on the screen and the button that saves it (Check In's spot name, Log a harvest's notes and Save, Download this area's name, sign-in and profile fields), because only Chat avoided the keyboard; Android resizes the window itself. One rule in `app/src/ui/keyboard.ts` (`keyboardAvoidingBehavior`, `KEYBOARD_SCROLL_PROPS`) now used by `Sheet`, `Screen`, Check In and Chat. Clean: no field action awaits the club API, Cognito or a tile or weather host; no spinner or cold-start fetch on the way to the map, check-in, chat, Ask for a Hand, overdue, stands and zones, harvests or sunrise and sunset; a refresh with no signal never signs out (only Cognito's own refusal does) and signed out still lists every club on the phone; club edits and a renamed hunter queue in the outbox; the NWS forecast is cached with a 15 s timeout; no NetInfo (sync is tried and fails quietly, by design). Parity clean: Bluetooth, location (precise, Allow Once), notifications (Android 13 channel first, iOS provisional), Android foreground service vs iOS `bluetooth-central`, every `Platform.OS` branch has a path on both, and app.config permission strings match the in-app reasons. Open: (a) device check that Android 15 edge-to-edge still resizes for the keyboard (Expo SDK 58), and the map editor's and Share shape's detent sheets with the keyboard on iOS; (b) decision: chat notices are Android DEFAULT importance (no heads-up) but iOS `active` (banner) **done** (branch `notif-parity`, #358: chat is HIGH on Android, channel `chat-messages`); (c) known: overdue notices scheduled ahead are inexact under Android Doze (`SCHEDULE_EXACT_ALARM`), and neither platform has background location (owner question of 2026-12-08). Tests: app 2176 pass (4 new keyboard tests), root typecheck and lint pass.
- 2026-12-09 **Open follow-ups (storage audit and leaving a party):**
  - Android `RadioLinkService.kt` `startForeground` lacks try/catch: done in #351 at c515eb0; Android CI build green, device check pending in build 13.
  - Billing skeleton matches a paid club only (trial clubs' extra line and alerts still shift).
  - Stands and zones loading positions are not measured across stages.
  - docs/redesign screenshots total about 311 MB in the repo (trim or move out).
- 2026-12-09 **Done:** Request #16. Access and ID tokens last 15 minutes on both Cognito clients (web and app); refresh tokens unchanged. Stack updated 2026-12-09 16:06 UTC, drift IN_SYNC.
- 2026-12-09 13:35 UTC: daily owner status email sent ("Hunt Club Mesh status — 2026-12-09"). The next one is due 2026-12-10 at the first check-in at or after 13:00 UTC.
- 2026-12-08 13:10 UTC: daily owner status email sent ("Hunt Club Mesh status — 2026-12-08"). The next one is due 2026-12-09 at the first check-in at or after 13:00 UTC.
- 2026-12-08 **Sync and offline audit (coordinator, proactive).** Found 7 confirmed bugs and 4 suspicions; all are fixed, or were found already fixed:
  - #317 at 21108b9 (club keys): a scanned Club QR replaces the saved admin key; a map pack replace keeps the old archive until the new one is in. The single-link finding was already fixed by #240.
  - #318 at a11718e (mesh): a failed write re-pumps the send queue with backoff; the transport reconnects after 3 failed writes; a failed transaction fails as a whole; a packet cut mid-write is not reported sent. The position-while-checked-out finding was already handled by #236 and #310.
  - #319 at b70d730 (club sync): idempotent creates (`createOnce`, the phone's UUID as the place id); one sync at a time; nothing waits on the network; one 20s `REQUEST_TIMEOUT_MS` for the club API and Cognito; only the club API's own final codes count as refusals; `map_changed` (409) is retried.

  **Known gap (only firmware could close it):** if the app dies while checked in, the radio keeps sharing until the app reconnects.

  **Deploy note:** the club API must deploy before any app build that includes #319. Dev deploys on merge.

  **Open suggestions:**
  - Conflicts other than `map_changed` are still final.
  - The cached entitlement is a plain `features_until`, not the signed token SPEC describes.
  - `firstPaid` uses the first paid club, not the radio's club.

- 2026-12-08 **Merged (since #319):**
  - #320 at 66486d5: STATUS (sync and offline audit #317–#319, deploy note, open suggestions, next parity audit).
  - #321 at 377ea50: an Ask for a Hand made before the radio links (no node number yet) is saved, not lost, and goes out when the radio links; an incoming Ask for a Hand gives one short, calm vibration while the app is on screen; the help pin uses the fresher of the radio's and the phone's fix; "Still out?" comes up on time without the radio (only the OverdueAlert waits for it).
  - #322 at d8fd677: the Android background service starts when the app wants a link; a revoked Bluetooth permission shows its own link state (`permissionDenied`, `permissionNeeded`) with the fix; a spot pin needs a fresh, close, precise fix (`PIN_FIX_LIMITS`); warnings when alerts can't reach a locked phone and when Android battery saving may cut the radio link; new in-repo Expo module `app/modules/phone-settings` (no new dependency, listed in SPEC).
  - #323 at e169949: mesh wire audit fixes (below).
  - #324 at ac6a1d6: UI Director 2026-12-08 fixes (see the UAT and UI review table); chrome budget 26% at 375px and narrower, where the 48px tap targets set the floor (`mapChrome.budget`).

- 2026-12-08 **Platform, permissions and background audit (coordinator, proactive).** Found 4 bugs, 1 dismissed finding and 6 suspicions. The bugs are fixed in #322 (with #321 for Ask for a Hand and "Still out?" before the radio links):
  1. The Android background service started only once the link was up, and a refused start was dropped, so a link that first came up in the background left alerts unable to reach a locked phone.
  2. A revoked Bluetooth permission left the link reading "Reconnecting" for ever.
  3. The check-in pin took a cached fix of any age and accuracy; on iOS a lapsed Allow Once still counted as allowed, and iOS fix times were read as milliseconds.
  4. Nothing warned when notifications were off (iOS Deliver Quietly counted as allowed) or when Android battery optimisation could close the app with the screen off.

  **Dismissed:** the radio position broadcast was already precision 0 when checked out.

  **Suspicions** that need a phone are listed under "Needs a device" below.

- 2026-12-08 **Mesh wire-compatibility audit (coordinator, proactive).** Found 4 bugs and 4 suspicions; the bugs are fixed in #323. Stock firmware settings and logging (no channel keys or message bodies) were clean.
  1. A harvest note over the 200-byte cap failed the share; it is now trimmed.
  2. Text length had no single byte limit; one limit in `packages/mesh` (`TEXT_MAX_BYTES`, `textRoom`), with a counter on iOS and Android.
  3. A late CheckIn could replace a newer one, and a late OverdueAlert could arrive for a check-in that had ended.
  4. An unknown enum value dropped the whole message; it now reads as absent (a HelpRequest is never dropped over an optional field).

  **Suspicions:** 4; #323 also adds StandListVersion policy versioning (a policy applies only from a version at least as new as the one held) and per-type de-duplication tests for every broadcast type.

- 2026-12-08 **Needs a device** (agents can't reach phones or radios):
  - Overdue timers on a locked phone: iOS suspend and Android Doze. Consider `SCHEDULE_EXACT_ALARM` on Android.
  - iOS Bluetooth state-restoration wiring.
  - Both native modules, including the new `app/modules/phone-settings`, on real iOS and Android phones.
  - The device steps added to docs/testing.

- 2026-12-08 **UI review reply:** replied in the UI Director thread (review of dev 2026-12-08) with what changed in #324 and why contour fading over towns was skipped.

- 2026-12-09 **TestFlight 0.1.0 (12)** went out 01:49 UTC and is ready to test. It was built after #324 merged (2026-12-08 16:39 UTC), so it should carry #321–#324.

- 2026-12-09 **Next:** self-audit of web admin and club API input validation (coordinator, proactive).
- 2026-12-07 13:06 UTC: daily owner status email sent ("Hunt Club Mesh status — 2026-12-07", msg 1a2509b9ecaa8988). It covers #262 to #277 and both clean UAT retests, says nothing is in progress, and asks again for the Contours and Public land runs, the build 9 error log, the backlog go-ahead and the "mini map". No email, PRs or workers 00:04–13:04 UTC. The next one is due 2026-12-08 at the first check-in at or after 13:00 UTC.
- 2026-12-06 **Follow-ups:** re-run `web/scripts/basemap-thumbs.ts` once the contours archive is on the tile host. From #274: a request ended before restore with no saved copy may be receipted again if retried (pre-existing).
- 2026-12-10 13:35 UTC: daily owner status email sent ("Hunt Club Mesh status — 2026-12-10", msg 1a2602c5c163a82e). Covers #325–#359, the three self-audits, the web UI sign-off, build 13 device checks, the Privacy text to read, and open questions (member removal and club key, full-party refusal and Ask for a Hand, older ones, and the D4 approval date: STATUS says 2026-12-06, the coordinator said 2026-12-08). Next one due 2026-12-11 at the first check-in at or after 13:00 UTC.
- 2026-12-10 **Merged:** #361 at 83d4fc7 (Deploy dev green). **DRY audit (branch `dry-audit`)** of app, web, site, infra and packages: 10 fixes, one source each for the no-connection message (`NO_CONNECTION`), "Radio not connected yet" (`RADIO_NOT_CONNECTED`), degrees to radians (`RADIANS_PER_DEGREE`), `DAY_MS` and `FEET_PER_METRE` in web, mesh `bytesEqual` and `BAD_KEY_LENGTH`, request timeouts via `withDeadline` (NWS, place search, geocode route), the chat "radio didn't take the message" text and the screenshot routes; larger items (two scale bars, two map legends and layer sheets, app vs web map helpers) deferred.
- 2026-12-10 **Merged:** #363 at 7a527b3 (Deploy dev green). **DRY follow-up (branch `dry-followup`, from #361's deferred list):** shared `midpoint` (plan pinch, property line), web `ringsBox` via `pointsBounds`, web `TIME_ZONE` via `deviceTimeZone()` (UTC fallback), `MAP_PACK_CLUB_INACTIVE`, `SOMETHING_WENT_WRONG`, app `CHECK_IN_ROUTE`, shared `CHEAHA` (tile build check, contours test, map renders); the two `samePlace` and shared `ringsBox` left (different things).
- 2026-12-10 **Merged:** #365 at 5f263f0 (Deploy dev, CI and App screenshots green). **Branch `scale-bar` (from #361's deferred list):** one scale bar in `packages/shared` (`scaleBar`, `SCALE_STEPS_FEET`, `scaleBarLabel`; units `FEET_PER_METRE`, `FEET_PER_MILE`, `METRES_PER_MILE` in `units.ts`); app `mapScaleBar` and web `ClubMap` only draw it; app `FOOT_M`/`MILE_M` and web `FEET_PER_MILE` removed. Steps 1-2-5 (50, 100, 200, 500, 1,000, 2,000 ft, ½, 1, 2, 5, 10, 25 mi), read "1,000 ft" on both (app was "1000 ft"); `METRES_PER_MILE` exactly 1609.344. The app's steps change at some zooms (200 ft where it showed 100 or 250 ft, 2,000 ft where it showed 1000 ft, 50 ft at very close zoom): check on a device in the next build. The web admin's foot labels are unchanged; far zoomed out it now goes on to 10 and 25 mi.
- 2026-12-10 **CI flake (not a code failure), resolved:** App screenshots "Android phone 390 dp" failed on 7a527b3 because the NDK 27.1.12297006 download was corrupt ("Error reading Zip content"); the tablet job passed. The Android packageDebug failure on f5f2c0e (a docs-only commit) was the same kind of one-off runner failure. CI and App screenshots passed on 5f263f0.

## UAT and UI review (Grok Bot)

Owner rule (2026-11-26): Grok Bot runs UAT and reviews UI decisions by email. Every finding is logged here and answered in its thread.

| Date | Thread / subject | Finding | Decision | PR |
|---|---|---|---|---|
| 2026-12-11 | UI Director: review of #367 (dev, 8f8f630) | The one-line credit fix holds (whole, short, else "©" and its info button; 8 px clear of the scale) | Verified | #367 |
| 2026-12-11 | UI Director: review of #367 (dev, 8f8f630) | SHOULD FIX: in the daylight theme on the dark styles (Night Scout, Red light), at 375 and 1280, the scale backing is the light plate (`--map-backing` under data-theme=light) and the bar and "1,000 ft" keep the light theme's white halo: a light pill with white blobs round dark glyphs, worse than before #367; the sign-in preview over dark imagery in daylight the same | Accepted, branch `scale-backing`. Cause: the web's backing followed the app theme, the map style was dark. The footer line (backing, bar, its length, the credit and its info button) now draws in the map style's picture (`stylePictures` in packages/design: Hybrid, Aerial and Night Scout dark, Topo light, Red light its reds) on the web (`--map-style-text`, `--map-style-halo`, `--map-style-backing` under `data-map-style`, from `mapStyleCss`) and in the app (`useStylePicture`); the `mapBacking` theme token is removed. The app had the same mismatch: Red light drew in the field picture's white in the dark and daylight themes, and Topo by day sat on a dark plate. Contrast and lightness tests for every basemap (Hybrid, Topo, Aerial, Night Scout, Red light) under both app themes on web and app (`@huntclub/design/testing`). Shots in docs/redesign/ui-1211/. Extended (coordinator, same day): every word and halo drawn on or over the map takes the same picture, with no second mapping: stand, zone and property names, a closed stand's quieter name (`MapPicture.quiet`, `--map-style-quiet`), the legend's stops and swatch edges, the property line editor's cross and, in the app, hunters', help, shape and "You" labels (`MapLabel`, `HaloText`, `useStylePicture`). The club's marks start from the style's picture too (shared `mapStylePicture`, was `clubMarkPicture`); `mapChrome.labels.text` keeps only size, weight and halo. The stands' plates and icons on the ground take the style's theme: on the web the ground and editors carry its `data-theme` and packages/ui theme.css now declares `[data-theme="red"]` (Red light by day had fallen back to the page's white plates and halos); in the app `MapGround` (a `ThemeOverride`) on the Map tab and the club map editor, on iOS, Android and the web alike. HUD surfaces over the map (the icon stack, the status pill, the legend's head card, sheets) keep the page or app theme on both. Tests: names and the quieter name at 7:1 and 4.5:1 per style (design), every stand and zone name in the style's picture for each style under both page themes (web), a stand's name and halo copies in the style's picture and its plate in the style's theme for each style under both app themes (app). Red light daylight shots re-taken with stand names | branch `scale-backing` |
| 2026-12-11 | UI Director: review of #367 (dev, 8f8f630) | Nice to have: at the far zoom-out limit the bar shrinks to a 2.5 px stub beside "25 mi" | Accepted, branch `scale-backing`. The shared 1-2-5 steps (`SCALE_STEPS_FEET`) go on to 50, 100, 200, 500, 1,000, 2,000 and 5,000 mi, past both maps' furthest zoom (web `VIEW_ZOOM.min`, app MapLibre zoom 0); each step is at most 2.5 times the last, so the bar is never under `SCALE_BAR_MIN_SHARE` (40%) of its room: 22 px of the web's 56, 56 pt of the app's 140. Tested at the minimum zoom on both | branch `scale-backing` |
| 2026-12-11 | UAT note (2026-12-10) | The SE corner handle no longer sits on the scale bar in Edit property line | Closed: fixed by #368, merged at ee49507 | #368 |
| 2026-12-10 | UAT retest: Deploy dev run 208 (#365) | 0 new issues | Accepted | #365 |
| 2026-12-10 | UAT retest: Deploy dev run 208 (#365) | Note: iPhone SE 375x667 (WebKit, Chromium), Edit property line: the bottom-left corner handle sits on the map scale bar (footer line), still grabbable; iPhone 15 at 390 and desktop clear | Accepted. Draw-mode fit keeps the editor's padding above the footer line's row (`openMapInsets` `handles`; new `FOOTER_ROW` = `mapChrome.footer.height` + inset), as it does below the pill, so no corner's 48 px target lands on the scale bar or credit and the shape centres on the cross. Web property line and zone editors; the app's editors (iOS, Android) share it through `openMapPadding` | branch `draw-fit` |
| 2026-12-10 | UI Director: web review of #361, #363, #365 (dev) | No regression; the web stays signed off | Signed off | #361, #363, #365 |
| 2026-12-10 | UI Director: web review of #361, #363, #365 (dev) | Nice to have: at 375 px the map credit wraps to two lines, so "contributors" sits beside the scale and crowds the (i) button | Accepted. The shared `fitCredit` keeps the credit to one line, else collapses it to "©" and the (i) button (48 px target); the credit sits 8 px (`mapChrome.footer.gap`) clear of the scale. Web and app (iOS, Android) alike. Shots in docs/redesign/ui-1210/ | branch `map-footer` |
| 2026-12-10 | UI Director: web review of #361, #363, #365 (dev) | Nice to have: on the desktop aerial, place labels run under the scale bar and are hard to read | Accepted. The scale bar and its length sit on a translucent backing (`mapChrome.scale.backing`: 4 px pad, small radius), the new `mapBacking` theme token (plate at `MAP_BACKING_ALPHA`, light, dark and red) on the web and the map picture's `backing` in the app; text stays 13 px, 4.5:1 over every basemap | branch `map-footer` |
| 2026-12-10 | UAT retest: Deploy dev runs 206-207 (#361, #363) | 0 new issues; no regressions from the DRY refactors | Closed | — |
| 2026-12-10 | UAT retest: Deploy dev runs 199-205 | 0 new issues. The Stands and zones Zones card jump (Polish, 2026-12-09) is fixed: it holds on reload at 1280, 375 and 390 px, in WebKit and Chromium. A shift on a true first load is expected | Closed (verified fixed) | #346 |
| 2026-12-10 | UAT retest: Deploy dev runs 199-205 | On a true first visit, the Billing Invoices card moves 20 px on phones (below the fold) | Accepted as is, as the UI Director already did | #349 |
| 2026-12-10 | UAT retest: Deploy dev runs 199-205 | Copy note: "radio" still appears in the Billing footnote ("The radio, chat and Ask for a Hand keep working…") and in the desktop Roster "Radio" column and "No radio paired" cell | Keep. #355 and #356 removed channel and key wording only; naming the hunter's own radio is allowed, and the footnote states that the mesh is free forever | — |
| 2026-12-10 | UI Director: on-screen review of #353 (dev) | Billing first visit: the alert box is present in the same frame as the cards; its text fades in over about 200 ms; no fade under reduced motion | Verified; web UI remains signed off | #353 |
| 2026-12-10 | UI Director: review of #349 (dev) | Billing first visit: the blank content area is fixed | Accepted as fixed | #349 |
| 2026-12-10 | UI Director: review of #349 (dev) | Repeat visits and first paint: no regression | Accepted as fixed | #349 |
| 2026-12-10 | UI Director: review of #349 (dev) | Web UI signed off | Signed off | #349 |
| 2026-12-10 | UI Director: review of #349 (dev) | NICE TO HAVE 1: Billing first visit, trial ending and past due: the cards move to their place in one frame, but the alert slot above them reads empty for about 50-150 ms before the alert fades in (about 150 ms) | Accepted (#353 at 900f02e). Cause: the first-visit fade (`EASE_IN`) animated the whole Alert from opacity 0, tint and border included, so its box held the space but drew nothing for the first frames (a faint tint at low opacity, plus the animation's start). The notice already mounted in the same render as the cards (`firstLoad` is read once, at mount). Fix: the box is drawn whole in that frame; only its icon and words fade in (`motion-safe:*:`, 200 ms, none under reduced motion). Repeat visits and no subscription unchanged; first-paint.css byte-identical | #353 |
| 2026-12-10 | UI Director: review of #349 (dev) | NICE TO HAVE 2: a trial club's first visit moves the trial line 20 px | Not taken: not worth a change, per the reviewer | — |
| 2026-12-10 | UI Director: review of #346 (dev) | Billing repeat visit: fixed in all states, widths and themes | Accepted as fixed | #346 |
| 2026-12-10 | UI Director: review of #346 (dev) | Stands and zones repeat visit: fixed | Accepted as fixed | #346 |
| 2026-12-10 | UI Director: review of #346 (dev) | Font: no headline jump on WebKit and Chromium (not checked on a real iPhone or Android phone) | Accepted; real-device check still open | #346 |
| 2026-12-10 | UI Director: review of #346 (dev) | First paint about 1.9 s on slow 3G | Accepted | #346 |
| 2026-12-10 | UI Director: review of #346 (dev) | SHOULD FIX: Billing first visit (nothing cached) draws only the title block; the content area is blank for about 7 s on slow 3G | Accepted, this PR (branch `ui-first-visit`). A first visit draws a neutral default: the paid plan's shape with no notice (plan card and invoices card), `BILLING_FIRST_VISIT`, through the same parts table a kept paid shape uses, in the app and in the first paint's script. It may move once when the data comes; a late notice still eases in over 200 ms (none under reduced motion). Repeat visits unchanged. first-paint.css byte-identical (5,651 bytes gzipped at level 9, budget 5,888) | `ui-first-visit` |
| 2026-12-10 | UI Director: review of #346 (dev) | NICE TO HAVE: first-paint.css 5.4 KB | Accepted as is: no inline CSS, no CSP change | #346 |
| 2026-12-10 | UI Director: review of #346 (dev) | NICE TO HAVE: Stands and zones first visit draws the member shape (no Add stand) when the role is known | Accepted if the role is known. Outcome: no change needed. The role is known before anything loads: the web admin opens only a club the signed-in person administers (GET /me/clubs, `chooseClub` with `administers` in `web/src/api/admin.ts`); a member with no admin club gets Create your club first. So the first visit's admin shape is already the viewer's role; a member's page shows only if the member list has since said otherwise, and that is kept for the next load. Documented on `PLACES_FIRST_VISIT` | `ui-first-visit` |
| 2026-12-09 | UI Director: review of the web admin (dev), round 4 | MUST 1: Billing jumps in every non-paid state (a trial's line, a notice, no subscription); #344's empty reserved line under Active on paid plans; the alert moved under the cards on a phone | Accepted (branch ui-1209f). Each load keeps the club's shape (plan, notice, offer: no dates, amounts or names) per club in local storage through one helper (`web/src/clubShape.ts`, `billingShape.ts`); the placeholder draws it, in the app and in index.html's first paint (its script reads it, no inline script). A club not seen draws the title and no cards (never a guessed shape); its notice then fades in over 200 ms (none under reduced motion). #344's line removed; the notice is above the cards at every width. Text waits on no font: a metric-matched Arial stand-in for Archivo (`fontFallback`) wraps lines the same before the swap (no subscription had dropped Invoices 24-42 px). shoot.ts holds the card tops at first paint, title drawn and loaded for paid, free trial, trial ending, set not to renew, past due and no subscription, kept and first visit, at 375, 390 and 1280, both themes: all equal (390: paid 121/473, past due 285/657, none Invoices 743) | #346 |
| 2026-12-09 | UI Director: on-screen review of #344 | Paid: no blank line ever; alert above the cards, its space reserved from the cached state, easing in only on a true first load; no-subscription skeleton draws the Subscribe offer; Stands and zones: cache the role and the counts per club and draw them; one per-club cache helper | Accepted (branch ui-1209f). Billing as above. Stands and zones keeps the role and the stand and zone counts (`placesShape.ts`, same helper): its placeholder has a member's header without Add stand, a row per stand and zone, the empty state at none (first paint: up to 12 rows, the rest hidden by CSS). Kept: tops equal at all three stages for admin and member with 1, 3 and 5 stands at 375, 390, 1280, both themes (390 admin 547 / Zones 749, 927, 1105; member 483 / 685, 863, 1041). First visit draws an admin's 3 and 3 and may move once (tolerated) | #346 |
| 2026-12-09 | UI Director: round 4 and on-screen review of #344 | SHOULD 1: first-paint.css about 10 KB compressed and first paint 2.3-2.7 s on dev; cap it at 2 KB | Partly accepted. Now 5.4 KB gzipped (from 10.7): only the rules, tokens and keyframes the placeholders use, selector lists cut to what matches, short class names in the first paint's markup and its sheet (index.html 8.0 KB gzipped, from about 10.5). Build fails above 5.75 KB (`FIRST_PAINT_CSS_BUDGET`). 2 KB is not reachable while the first paint draws the shell and cards where they land: base, tokens and faces alone are about 2.4 KB. Local slow 3G (400 ms, 500 Kbps): first paint median 1.30 s (153 samples) against 1.38-1.50 s on main; the floor is two round trips (HTML, then the stylesheet), and dev adds the connection's set-up. A bigger drop needs the stylesheet inlined under a CSP hash (an infra change), not fewer bytes | #346 |
| 2026-12-09 | UAT (Polish) | Stands and zones: the Zones card jumps on a small club (its placeholder drew 3 stand rows whatever the club had) | Accepted. Covered from the second load on (UI Director confirmed on dev 2026-12-10); a first load with nothing kept may still move once. The page keeps the club's role and stand and zone counts per club (`web/src/placesShape.ts`, `clubShape.ts`) and its placeholder, in the app and the first paint, draws that many rows (the empty state at none); kept loads hold the Zones card's top at 375, 390 and 1280 (shoot.ts) | #346 |
| 2026-12-09 | UAT (Minor, open since 2026-12-07, still failing at 14538d1) | Night Scout at property zoom still looks like Topo: the ground stays light, only the top band and controls go dark (Chromium desktop (216,231,199) vs Topo (224,240,205); WebKit 390 (193,205,179) vs (227,239,210)) | Accepted. Cause: at property zoom the club's USGS Topo map pack covers the map, drawn right over the paper with the aerial's lift, so Night Scout showed daylight USGS Topo; #329 dimmed only the ground and the property line. Fixed in the one style catalog: a dark paper style paints its pack as a night picture (`basemapPalettes.nightScout.pack`: raster brightness reversed, hue turned back; `imageryPaint` in shared mapStyle.ts), so the web and the app both draw it, and the pack's own lines read light offline. Average map colour at property zoom with a Topo pack, Chromium: desktop Night Scout (219,218,215) to (50,49,46), 390 (194,194,189) to (48,48,43); Topo unchanged (240,238,235) and (238,237,232). Screenshots docs/redesign/ui-1209e/. WebKit not installed here. UAT retest 2026-12-09 5:35 PM CT: FIXED in Chromium and WebKit | #345 |
| 2026-12-09 | UAT (Minor) | My club's "N need you" chip and Today pill have about 45-47 px of hit area | Accepted. Shapes stay small; the kit's invisible `hit` area (as buttons and links) is now whole: it was cut by the sheet's 1 px top border (the frame's clip) and by the tab bar's border over the view's last pixel. The sheet's edge is now drawn without taking room, and the shell's view height leaves the tab bar's border. At 390, 375 and 851x393 (Chromium): chip 100 x 22 drawn, hit 46 to 48 tall; pill 164 x 40 drawn, 48 hit; Show more's 48 x 48 untouched. ui-check measures a kit chip (22 drawn, 48 x 48 hit on touch). UAT retest 2026-12-09 5:35 PM CT: FIXED in Chromium and WebKit | #345 |
| 2026-12-09 | UI Director: review of the web admin (dev), round 3 | MUST 1: Billing's placeholder jumps: at 390 the Invoices card top 334 in the first paint, 371 when the title draws (+37), 474 with the data (+103); the Club plan card 208 as a placeholder, 335 loaded | Accepted. The placeholder is built from the page's own frames (`pages/billingCards.tsx`: the layout, the Club plan card with Status, Plan and price, Renews on and Manage subscription, the Invoices card as its empty state) and the header's place from PageHeader's frame (`PageHeaderShape`), in the page, the shell skeleton and index.html's first paint. Card tops now equal in all three at 375, 390 and 1280, both themes (390: Club plan 121, Invoices 473); shoot.ts checks it | #342 |
| 2026-12-09 | UI Director: review of the web admin (dev), round 3 | SHOULD 1: first paint late on slow 3G (2.6-3.0 s): the render-blocking main stylesheet competes with the module preloads | Accepted. first-paint.css is the only render-blocking stylesheet: the rules the placeholder uses, cut from the app's built CSS (`web/css-subset.ts`), the token sheet whole; the app's stylesheet loads as media="print" and is turned on before React draws (`applyAppStyles`), CSP unchanged. Local slow 3G: first paint about 1650 to about 1410 ms (React draws about 160 ms later, as the placeholder's rules come twice); shoot.ts checks React never draws unstyled | #342 |
| 2026-12-09 | UI Director: review of the web admin (dev), round 3 | SHOULD 2: inputs and selects under 48 px on touch (Filter stands 36, Find a member and the season picker 44, the three Create club fields 44) | Accepted. Fixed once in the kit: Input and NativeSelect take the 48 px touch floor (`field` in `WEB_TOUCH_FLOOR_CONTROLS`, as Button and Tabs); all six measure 48 tall at 390, desktop unchanged | #342 |
| 2026-12-09 | UI Director: re-review of #329 on dev (slow 3G 400 ms / 500 Kbps; 375, 390, 1280; light and dark) | MUST: first paint is blank: My club and Billing show an empty page for 1-2 s until the JS runs; light theme then steps from light grey to the dark olive map | Accepted. index.html carries the loading layout itself, rendered at build time from `ShellSkeleton` for every page (`web/first-paint.ts`, `firstPaintBuild.tsx`): shell frame, the tab bar with its real icons and words, the map block, the sheet header or the panel rows, Billing's cards. A blocking first-paint script (its own file: CSP unchanged) names the page and the map style from the stored choices (`mapStyleIdOf`, generated), so the map block is that style's ground and the page the theme's canvas, both from the token stylesheet. React replaces it and its placeholder continues at once. Shoot check `first-paint`: frames under throttling, skeleton asserted about 300 ms after first paint at 375, 390, 1280 | #332 |
| 2026-12-09 | UI Director: re-review of #329 on dev | SHOULD: contours at z10-11 still an orange mat (1,919 index lines at z10) | Accepted. Below z12 only every second index line (400 ft), in the one shared layer definition (`CONTOURS.wideZoom`, `intervals.wide`) | #332 |
| 2026-12-09 | UI Director: re-review of #329 on dev | SHOULD: Find me accuracy ring's 1 px edge not visible | Accepted. A 1.5 px primary edge over a 3.5 px casing in the `youRing` token (white, or red light's casing), web and app (`mapChrome.markers.you.accuracy`) | #332 |
| 2026-12-09 | UI Director: re-review of #329 on dev | SHOULD: 48 px touch floor for inputs, selects, row links, chips and Create club, not only Button and Tabs | Accepted. Once in the kit: the `hit` utility now follows the kit's touch media (`TOUCH_MEDIA`, not only a coarse pointer), and an interactive Badge (a chip) takes the hit area and focus ring itself. Fields keep their 44 px shape with a 48 px hit area. Create club is a kit Button (36 desktop, 48 touch). The shoot's touch check now covers page controls too | #332 |
| 2026-12-09 | UI Director: review of dev (2026-12-09) | MUST: My club cold load goes blank, a three-bar stub, grey, then an empty olive map (phone and desktop) | Accepted. A kept session loads in the shell's frame (`ShellSkeleton`), and My club's placeholder is its final layout (`club`: the map, the sheet's peek with its header row, the side panel's Today and Needs you rows), from the same classes as ClubView and MapSheet. Until tiles draw, the map fills with the stored style's own ground (`--map-style-ground` per `data-map-style`). Billing has its own placeholder (`billing`). Shoot check `clubSkeleton` at 1280, 390 and 375 | PR pending |
| 2026-12-09 | UI Director: review of dev (2026-12-09) | SHOULD: contours: minor (40 ft) lines from z13 only, index lines below, labels from z12, on every style | Accepted. `CONTOURS.minorZoom` in the one shared contour layer definition (`vectorContours`), used by every style | PR pending |
| 2026-12-09 | UI Director: review of dev (2026-12-09) | SHOULD: public land legend rows outside the title's card | Accepted. The title and all six rows in one card (`legendCard`) | PR pending |
| 2026-12-09 | UI Director: review of dev (2026-12-09) | SHOULD: Find me: fly to z15, a 1px accuracy ring edge, a dot that stands apart from orange contours and the brand colour | Accepted. `FIND_ME_ZOOM` 15 on web and app; accuracy edge 1 px; the dot gets a ring from the `youRing` token (white, or the red-light casing) | PR pending |
| 2026-12-09 | UI Director: review of dev (2026-12-09) | SHOULD: Night Scout: property line too strong; stand labels too close to the pin | Accepted. The property line dimmed to 60% from the palette's `propertyLine.opacity` token; stand names 10 px out from the pin (`labels.standGap`), web and app | PR pending |
| 2026-12-09 | UI Director: review of dev (2026-12-09) | SHOULD: Create club form: focus the first invalid field, clear a stale No connection banner, 48px Create club | Accepted. `useFirstInvalidFocus`; the banner clears on change and on resubmit; the button takes the touch floor | PR pending |
| 2026-12-09 | UI Director: review of dev (2026-12-09) | SHOULD: 48px touch targets on the web phone layout (Add stand, Draw zone, row Actions, Filter, Invite members, Show QR code, Start over, Show more) | Accepted. Fixed once in the kit: Button and Tabs take a 48 px floor on touch (`webControlSize`, `WEB_TOUCH_FLOOR_CONTROLS`), not per button | PR pending |
| 2026-12-09 | UI Director: review of dev (2026-12-09) | NICE: Fix this zone as a small red label over grey words; Zone only waiting card names the viewing admin; Topo cover one step greener | Accepted. `ZoneFixNote`; "Waiting for you, ..." (or just the others); Topo wood and grass one step greener | PR pending |
| 2026-12-08 | UI Director: review of dev (2026-12-08) | MUST 1: Stands and zones overflows (an unwrapped zone-error line made the page 756 px wide at 390; on desktop the table clipped Actions) | Accepted. The zone's Fix this zone note sits under its name and wraps (`overflow-wrap:anywhere`, `min-w-0`); the table scrolls sideways with its Actions column pinned (`pin` in the kit's DataTable). Shoot check `stands-zone-problem` (scenario `zoneProblem`) at every CLUB_VIEWPORTS size, plus a unit test | #324 |
| 2026-12-08 | UI Director: review of dev (2026-12-08) | MUST 2: Public land fill too heavy | Accepted. An 18% wash at the default step, a crisp 1.5 px edge at full strength, from `publicLand` tokens; the legend by category (PUBLIC_LAND_LEGEND) already existed | #324 |
| 2026-12-08 | UI Director: review of dev (2026-12-08) | MUST 3: Find me moves the map but shows no position marker | Accepted. Web: your dot with an accuracy ring (`markers.you.accuracy` token). App: the Map screen already had the dot; the accuracy ring is added there and the dot to Edit club map and Share a shape, which had the same gap | #324 |
| 2026-12-08 | UI Director: review of dev (2026-12-08) | SHOULD 4: Night Scout club overlay not themed | Accepted. The style's own zone colour and halo (`zone` in the basemap palette), and the club's marks and labels take the map style's theme on web and app | #324 |
| 2026-12-08 | UI Director: review of dev (2026-12-08) | SHOULD 5: Property label truncated on the map | Accepted. Zone and property names wrap to two lines before cutting (`labels.zone.maxLines`) | #324 |
| 2026-12-08 | UI Director: review of dev (2026-12-08) | SHOULD 6: Draw bar Cancel and Done are 32 px | Accepted at 48 px (CLAUDE.md min tap target), not the 44 px suggested | #324 |
| 2026-12-08 | UI Director: review of dev (2026-12-08) | SHOULD 7: Zone only refusal in Location privacy styled as a red error | Accepted. A neutral info status that names who needs to update the app; real failures stay red | #324 |
| 2026-12-08 | UI Director: review of dev (2026-12-08) | SHOULD 8: Pages blank for about 1.5 s while loading | Accepted. Each page's code loads behind a skeleton in its own layout (header included; Stands and zones' tables beside its map), and the delay counts once per run of placeholders, so the chain no longer goes blank between them | #324 |
| 2026-12-08 | UI Director: review of dev (2026-12-08) | SHOULD 9: Club QR sheet should state the join policy | Accepted. The sheet says beside the code that it is open to anyone with it, no approval. Clubs have no approval policy (SPEC: the invite adds the member), so there is no approval state to show | #324 |
| 2026-12-08 | UI Director: review of dev (2026-12-08) | SHOULD 10: Fade contours over dense built-up areas | Skipped. The contour tiles carry only elevation, and MapLibre cannot fade one source's lines by another source's polygons; a ground-coloured veil over OpenFreeMap landuse would also wash the aerial over towns. Revisit if contours are rebuilt with a built-up flag | Skipped (contour tiles carry no built-up flag) |
| 2026-12-08 | UI Director: review of dev (2026-12-08) | NICE: greener Topo, brighter Red light minor contours, equal Location sharing radio icons | Accepted. Topo wood and grass greener; Red light minor contours `RED.contourMinor`; radio icons no longer shrink beside a long hint | #324 |
| 2026-12-06 | UI Director: MapLibre on-screen review (dev df0a1fe) | MUST: contours and hillshade off by default; the Hillshade toggle is backwards; Topo has no timber; the "Contours" layer is the USGS raster export | Accepted. Hillshade on at sample strength, timber in Topo, the raster stays off by default and not called contours until vector contours (now approved) land | #254 |
| 2026-12-06 | UI Director: MapLibre on-screen review | MUST: credit cut off at 390 px in 3D and with more layers; USGS listed twice | Accepted. The credit is built from the active sources, de-duplicated, and wraps or collapses to fit | #254 |
| 2026-12-06 | UI Director: MapLibre on-screen review | MUST: Places, Roads and Water toggles do nothing; "Needs signal" chip on the web | Accepted | #253 |
| 2026-12-06 | UI Director: MapLibre on-screen review | MUST: Public land fails CORS (edits.nationalmap.gov) | Accepted. A fix within the free-user and banned-provider rules | #253 |
| 2026-12-06 | UI Director: MapLibre on-screen review | MUST: the map opens at z5.8 with no club; Fit property is buried in the picker | Accepted. Fit on load, and a Fit property map control | #253 |
| 2026-12-06 | UI Director: MapLibre on-screen review | SHOULD: the property line reads as a white road; Night Scout and red light aren't in the picker; System doesn't follow the OS; Night Scout is flat; no 3D sky or fog; the desktop picker clips; small thumbnails | Accepted, split between the two branches | #253, #254 |
| 2026-12-06 | UAT retest of #220–#228 | Polish (still failing after #221): Layers tooltip still showing 3 s after a tap on Close in WebKit (iPhone 15 and SE emulation); Chromium with touch is clean | Accepted: the shared `TooltipTrigger` opens on hover only for a mouse where `(hover: hover) and (pointer: fine)` matches and never after a touch (WebKit sends a still mouse move to the button under the lifted finger); keyboard focus still opens it. Unit test, and the phone check in `web/scripts/shoot.ts` now sends WebKit's move and waits 3 s | branch `uat-1206-polish` |
| 2026-12-06 | UAT retest of #220–#228 | Polish (new): web street address search finds nothing ("2101 6th St Tuscaloosa": "Nothing found") | Accepted: new club API route `GET /clubs/:clubId/geocode?q=` (Cognito, club members, Census `onelineaddress`, `{label, lat, lon}` only, input limits, timeout, private caching, no address in logs); the web's search uses it for addresses through the shared `searchPlace`; numbered streets now count as addresses; "Nothing found" for an address says how to write one. App unchanged (Census direct) | branch `uat-1206-polish` |
| 2026-12-06 | UI Director re-review of #253/#254 (dev a2cc095) | Verified: toggles, hillshade, no "Needs signal", fit on load, property line, picker clipping, thumbnails, image-contour label, credit fits at 390, System theme, Night Scout named, 3D sky/fog at 65+. Decision: 3D opens at pitch 65, max 72, fog values unchanged | Recorded | #253, #254 |
| 2026-12-06 | UI Director re-review | MUST: no vector contours in Hybrid/Topo/Night Scout | Accepted (already approved, in progress) | branch `contours-tiles` |
| 2026-12-06 | UI Director re-review | MUST: Public land still fails CORS; MUST: Topo not sage; MUST: club areas and property line in the app theme, not the map style's | Accepted. Chromium-only cause to find and fix, or hide the switch and chip until PAD-US moves to our CloudFront; sage landcover and lighter shadow; overlays follow the map style theme | branch `uidir-round2` |
| 2026-12-06 | UI Director re-review | SHOULD: Fit property 36/40 px not 48; legend chip over the credit at 390; short credit drops required credits; Night Scout flat ground is black; Hybrid roads thick and white | Accepted: 48 px with tooltip; chip stacked; short credit plus a 48 px info button with the full credits; lifted ground with dim texture; thinner cream roads at z14-15 | branch `uidir-round2` |
| 2026-12-06 | UAT retest 23:28 of 4 deploys (34a3b09 to d63dbfb) | 0 Blocker/Major/Minor/Polish. Fixed: a missing hosted archive draws nothing; the "map pack request failed (404)" console line went from 75 per harness run to 0, each archive asked once per page. Pass: map height, credit, 48 px controls, tilt, basemaps and overlays, gestures, 175-screen harness light and dark. #268, #270, #272 N/A on web. Not tested: contour and public land drawing (archives not built on main yet) | Closed. Replied 23:35 | #267 |
| 2026-12-06 | UAT retest 19:17 of 7 deploys (a2cc095 to 7000548) | 0 Blocker/Major/Minor/Polish. Fixed: public land no longer calls edits.nationalmap.gov (0 CORS or failed requests in Chromium); Layers tooltip stays closed after a tap close on WebKit; Start checkout 409 shows "already has a subscription" with Manage subscription. Pass: map height, 48 px controls, credit info, 3D tilt, basemaps and overlays, gestures, editing, 175-screen harness light and dark. Not tested: contour and public land drawing (archives not built on main yet) | Closed. Drawing retest after the owner runs the Contours and Public land workflows. Console 404 while an archive is missing added to follow-ups. Replied 19:37 | #258, #259, #261 |
| 2026-12-06 | UAT retest of 17 deploys (0db1558 to 49245ad) | Pass: address search, place ranking, fit on load, map height, gestures, editing, credit at 390. Major: Public land fails CORS in Chromium only (WebKit and plain fetch get 200). Polish (still failing): Layers tooltip after tap close in WebKit. Polish (new): checkout 409 shows a vague error | All accepted | branch `uidir-round2` |
| 2026-12-05 | UAT retest of #197–#218 | Minor: public land legend illegible in the dark theme ("Not a right to hunt" all but vanished on Topo; a button did not inherit the halo) | Accepted; fixed: the chip and opened title row on the HUD (`mapChrome.legend.head`, app and web), contrast test 4.5:1 over Topo and Aerial grounds in both themes | #221 |
| 2026-12-05 | UAT retest of #197–#218 | Minor: full-screen Club QR opened scrolled to the bottom (focus on Print, past the club name) | Accepted; fixed: focus opens on the club-name heading (`INITIAL_FOCUS`), the QR sized by the smallest of 28rem, the window width and height; checked on SE upright and phones on their side | #221 |
| 2026-12-05 | UAT retest of #197–#218 | Polish: Layers ring and tooltip stayed after a tap close in WebKit | Accepted; fixed: focus given back quietly (`data-quiet-focus`), honoured by the shared `focusRing` and `TooltipTrigger`; map-only workaround removed | #221 |
| 2026-12-05 | UAT retest 15:20 (#195 at 2ba7f7e, web picker) | 0 Blocker/Major/Minor. Pass: every basemap switches, one ring, persistence and hcm-basemap migration, Reset, fit on 5 iPhone profiles, Topo pack Offline, 0 overflow/errors. Polish: (1) Layers button keeps ring + tooltip after Close; (2) desktop panel 300 px full-height, labels wrap; (3) sheet header scrolls away on phones, Hybrid credit 9 lines, basemap notes not badges; (4) Info and back changes sheet height | Accepted; added to worker map-layers-pr3 | — |
| 2026-12-05 | UI Director 15:00 (map layers reply) | Plan accepted with conditions: no "better" claims until PR2/PR3 on a 390 px screen; three opacity steps; Hybrid stays Must Fix until seen; web parity or greyed rows; PAD-US legend visible on the map; D1–D6 to Jaycob plainly with cost per pack; screenshots via repo, not email | Accepted. #195, #197 merged; captures in docs/screens/app-ci/2ba7f7e (#196); D1–D7 email to Jaycob 15:05 (msg 1a246bced8a7d864); replied 15:20 | #195, #196, #197 |
| 2026-12-05 | UI Director 13:48 "Map layers upgrade" (audit of 6d13ff0; owner: "I also want better map layers. OnX map layers are significantly better.") | M1 imagery stops at 2.4 m/px (z16); M2 no parcels/owners; M3 no public land; M4 no contours/hillshade; M5 picker has no groups, memory, info, legend or opacity; M6 web/app parity; M7 packs hold one basemap, no overlays. S1 water, roads/trails; S2 real Hybrid; S3 remembered layers and club default; S4 real thumbnails; S5 slope; S6 data vintage. Summary: docs/research/map-layers-2026-12-05.md | Accepted as the plan. PR1 (catalog + picker shell, no new hosts or deps) started: worker map-layers-pr1. PR2 (hillshade, water, Hybrid, contours, roads; CSP img-src from the catalog) and PR3 (PAD-US public land) next. PR4 NAIP packs waits on D1; PR5 parcels on D2. D1–D7 asked of the owner in the reply | — |
| 2026-12-04 | UAT retest 19:02 (#187 at 3ed0e9b, #190 at bc7ba6c) | 0 new findings. Pass: Layers focus on the chosen basemap only; skeleton at the 16 px gutter; cached data on revisits (0 skeletons); Export CSV always shown and disabled with a reason; empty states with steps; dashed violet areas on the web; 5 iPhone profiles x 2 engines x 2 themes clean; desktop and tablet clean. Export is 36/40 px drawn, with the kit's 48x48 touch hit area | Closed; replied 19:10 | #187, #190 |
| 2026-12-04 | UI Director 15:04 (recheck of 9d919f1, app run 47313487599) | Meets the bar: Sign-in, Roster, Map packs, Billing, web My club, public site. Not there yet: Harvests, Stands, phone app. MF1 Club tab: Party subtitle, "Sign in" button for a signed-in admin, stacked boxed cards; MF2 check-in sheet: two stacked slide tracks, stray "Pick a stand", "Club stand" header; MF3 = MF8 CSP check not in CI | MF1, MF2 accepted (worker app-club-checkin). MF8 waits on the owner; I wrongly said it was live and corrected that in the reply (15:40). MF1 and MF2 done; screenshots checked (run 47373391422) | #189 |
| 2026-12-04 | UI Director 15:04 | SF4 Stands sits on the skeleton (stale-while-revalidate); SF5 Harvests Export missing with no data; SF6 area outline dotted chain too heavy (2 px dashed, halo, 10–15% fill); SF7 empty states float in a void | Accepted; done. SF6 dashes drawn as geometry, because the Android screenshot emulator doesn't render line-dasharray; violet #8A4FE0 awaits the Director's confirmation | #190 |
| 2026-12-04 | UAT retest 15:04 (19 deploys through 9d919f1) | 0 Blocker/Major/Minor. Verified: landscape phone menu, 30 px public h1, stacked Stands rows, skeleton overflow (#160), /features pictures, middots, Billing price, dark theme (124 runs, 0 errors), 310 light runs clean, map gestures. Refused edits not testable from the web | Closed for all verified items; replied 15:10 | #157, #159, #160, #177 |
| 2026-12-04 | UAT retest 15:04 | Polish: the Layers sheet opens with a focus ring on Topo, so both basemaps look picked; Polish: the loading skeleton is flush to the screen edges on phones | Accepted; fixed. Retest requested once Deploy dev passed | #187 |
| 2026-12-04 | App screenshots review (coordinator) 06:58, run 47281729820 | Area outline dots render in both themes and on the tablet board; /features board and map pack pictures restored (dev serves both, 200, checked 07:34) | Closed; all 03:00 and 05:58 items done | #176, #177 |
| 2026-12-04 | App screenshots review (coordinator) 05:58, run 47274150010 | Done: ladder stand labelled "Big Oak Ladder", named areas, tablet "Available stands" row fits. Area outline dots did not render on Android (neither `line-dasharray` nor the #174 symbol layer drew them): **done** (#176, circle layer) | Accepted; done. /features board and map pack pictures restored: **done** (#177) | #172–#174, #176, #177 |
| 2026-12-03 | UI Director (coordinator) 20:49 | Phase 3 (#151) live on dev; notice sent (msg 1a23dabc4561a6ac) | Sent for review | #151 |
| 2026-12-03 | UI Director (coordinator) 19:59 | Phase 4 (#150) live on dev; notice sent (msg 1a23d7dbe2ce7464) | Sent for review | #150 |
| 2026-12-03 | UI Director (coordinator) 19:30 | Phase 2 (#148, #149) live on dev; notice and 4 JPGs (msg 1a23d63587777fda) | Sent for review | #148, #149 |
| 2026-12-03 | UAT 19:41 redesign retest (#146–#149 on dev) | 0 new findings; all pass. The "0 stands" minor was still open | Closed for #146–#149. "0 stands" fixed in #151 (Phase 3), **awaiting retest**. Replied 20:05 with the #150 retest request; Phase 3 and site retest requested 20:49 | #146–#149, #151 |
| 2026-12-04 | App screenshots review (coordinator) 03:00, run 47251874369 | Fixed: tablet board without the taskbar, property framed with its line, pack reads "Downloaded Nov 14 · 1.9 MB". Open (all done): open stand marker reads like an upload button and has no name; club areas barely visible; tablet "Available stands" row cut off at 1280x800 | Accepted; **done**: marker, areas and Available stands row (#172, area dots #176); /features board and map pack pictures restored (#177) | #169, #170, #172, #176, #177 |
| 2026-12-04 | UI Director and UAT (coordinator) 00:40 | All 22:09 Must Fixes and UAT 22:59 findings on dev (Deploy dev and Lighthouse green at 4723fbf); 4 Android JPGs attached | Re-review and retest (incl. dark theme) requested | #155–#160 |
| 2026-12-03 | UAT retest 22:59 | Verified: "No assigned stands" (#151), admin pages, site layout (#150), My club formal pass (#149), follow-ups (#152); 310 iPhone runs clean. Light theme only | Closed for the verified items; dark theme still owed. Replied 23:08 | #149–#152 |
| 2026-12-03 | UAT retest 22:59 | Minor: phone menu taller than the landscape viewport; Polish: public h1 back to 36px on phones (regression); Polish: stacked Stands rows (acres unit; type and status on one line) | Accepted; fixed | #157 |
| 2026-12-03 | UI Director 22:09 (review of 41b3fb1) | Meets the bar: Sign-in, Roster, Map packs. Not there yet: My club, Stands, Harvests, Billing, public site, phone app | 8 Must, 5 Should, 1 Nice. Replied 22:40 with the plan | — |
| 2026-12-03 | UI Director 22:09 | MF1 app HUD pill and button stack have no fill on Android; MF2 check-in sheet clipped, tiles 58 and track 66; MF3 speckled timestamp halos; MF4 Club tab titled "Party" | Accepted; fixed. MF2 at 48px, not 44 (tap rule). Root cause of MF1: the HUD colours were only in `ui.effects`. App screenshots run 47224257605: map at rest 18.4% (budget 25) | #155 |
| 2026-12-03 | UI Director 22:09 | MF4 rest: ~25 legacy app screens, dead 48/52/64/62 button tokens | Accepted; fixed (33 files ported; BUTTON_HEIGHT, primaryButtonMin/MaxHeight, --button-min-height, --tap-min and the legacy layer deleted; `sizes.minTapTarget` kept as the one source) | #156 |
| 2026-12-03 | UI Director 22:09 | MF5 site hero and bento show the broken HUD; 3 "coming soon" tiles | Accepted; fixed: fresh captures from run 47227709962; board and map pack sections text-only until real captures exist | #159 |
| 2026-12-03 | UI Director 22:09 | MF6 Stands phone row menu and middot; MF7 Billing price (still missing); MF8 ui-check.ts CSP test in CI; SF1 admin default Dark; SF2 My club inset header, sunset pill duplicates the Today card; SF3 Harvests date range and refresh; SF4 empty Area cell; SF5 Pricing trial CTA and 36px price | Accepted; fixed, except the MF8 CI step: it needs a pinned Playwright install that is not in SPEC, so it waits on the owner (branch `ci-csp-check`). The Billing price was missing because subscriptions synced before #129 had no interval | #157 |
| 2026-12-03 | UI Director 22:09 | Inter; desktop body 14 | Kept: Archivo and body 16+ until the owner answers | — |
| 2026-12-03 | App screenshots review (coordinator) | The selected Check In tile had a weak selected state | Accepted | #148 |
| 2026-12-03 | App screenshots review (coordinator) | Map labels collided behind the Check In sheet | Accepted | #148 |
| 2026-12-03 | App screenshots review (coordinator) | "Edit club map" was a button holding a description | Accepted | #148 |
| 2026-12-03 | UI Director (coordinator) 17:10 | Phase 1 (#146) deployed to dev 17:00 UTC; deploy notice and 5 JPGs | Sent for review | #146 |
| 2026-12-03 | UAT retest 00:17 (read 16:10) | All 4 #139 fixes PASS. Minor: "0 stands" wording | Closed; the wording was fixed in Phase 3 as "N assigned stands" (#151), awaiting retest. Replied 16:12 | #139, #151 |
| 2026-12-03 | UI Director 14:57 | Plan accepted with conditions: app matches web; CSP test before the Phase 1 merge; ship 1b and 1c visibly together; no stalling. Rule conflicts are for Jaycob | Accepted; CSP test in #144. Replied 15:08 | #144, #146 |
| 2026-12-03 | UI Director 02:41 | FULL VISUAL REDESIGN ORDER (shadcn/ui), relayed as owner-directed ("Jaycob rejected the app") | Accepted; plan reply ~03:10 (phases 1a–1d, 2a–2c, 3, 4). Pushback kept: CLAUDE.md defaults (Archivo, 48 hit area, body 16, map text 13) until the owner answers | #143–#148 |
| 2026-12-02 | Main CI 0af40f9 | Clock-dependent web test failed ("Sunset in 2h" against a regex expecting "2h "); Deploy dev and screenshots passed | Fixed: fake clock plus readout edge-case tests | #140 |
| 2026-12-02 | UI Director (coordinator) 20:10 | App screenshots run 46953699914 green: landscape at rest 20.7% (was 31.0%), portrait 20.5%, editor 17.9% | Sent for review | #137 |
| 2026-12-02 | UAT 19:24 | 0 Blocker, 0 Major, 2 Minor, 2 Polish. Verified: landscape first view and editors, side sheet, hero, #128 stand and line editing, #129 polling, two-pane, seasons, billing, #131 roster and icon | Closed for the verified items | #128–#132 |
| 2026-12-02 | UAT 19:24 | 1 Saved area editor fits the property, not the area; 2 Stands page cramped in landscape; 3 Public header wraps at 861–914px; 4 Today pill card covers Layers and Find me | Accepted; fixed | #139 |
| 2026-12-02 | UAT 19:24 | Q: how are area stand counts made? | Answered 19:40: by assignment | — |
| 2026-12-02 | UI Director (coordinator) | App screenshots: daylight set 17:40, dark and editor 18:58 | Sent for review; landscape fix in #137 | #135–#137 |
| 2026-12-02 | UAT 15:26 | 0 Blocker, 0 Major, 2 Minor, 1 Polish. Verified: #126 picker, #124 labels, #125 and #127 landscape, Layers, Add stand in portrait, hero seam | Closed for the verified items | #124–#127 |
| 2026-12-02 | UAT 15:26 | 1 Landscape editor fit; 2 landscape first view | Accepted | #130 |
| 2026-12-02 | UAT 15:26 | 3 Hero plate overlap at 768/900 | Accepted | #132 |
| 2026-12-02 | UAT 15:26 | Side sheet only ~120px tall when raised in landscape | Accepted | #130 |
| 2026-12-02 | UI Director 15:12 | 11 Roster duplicate invite CTA | Accepted: one invite; the header "Invite members" button is secondary | #131 |
| 2026-12-02 | UI Director 15:12 | 12 Map packs icon | Accepted: Download icon | #131 |
| 2026-12-02 | UI Director 15:12 | Must 1: `app-screenshots.yml` should also run on push to main | Accepted: on push touching app/, packages/design, packages/shared; check Actions free-tier minutes | #131 |
| 2026-12-02 | UI Director 15:12 | Remaining items | Mapped to myclub-polish, hero-clean or #129 | #129, #130, #132 |
| 2026-12-02 | UI Director (coordinator note) | Stand editor opens at the peek with "Put at the cross" in the draw bar | Coordinator decision; asked for UI Director review | #127 |
| 2026-11-29 | UI Director 15:10 (read 12-02) | 1 Phone app screenshots | Needs the owner; #131 also runs the workflow on push to main | #131 |
| 2026-11-29 | UI Director 15:10 | 2 Desktop pill; 5 Today card; 6 Full sheet header; 8 Pill copy; 9 Side panel; 13 Need-you chip; 14 More sheet | Accepted | #130 |
| 2026-11-29 | UI Director 15:10 | 3 Stands two-pane rebuild; 11 Harvests; 12 Billing price | Accepted | #129 |
| 2026-11-29 | UI Director 15:10 | 4 Hero | Seam fixed (#122); smeared fields and fewer plates in #132 (sunset to the You plate, mesh line dropped) | #122, #132 |
| 2026-11-29 | UI Director 15:10 | 7 Show less | Done | #124 |
| 2026-11-29 | UI Director 15:10 | 10 Area labels | Accepted at 13px, not 12 (CLAUDE.md minimum map text) | #130 |
| 2026-11-29 | UI Director 15:10 | Stands page: show who is checked in | Backlog: needs a backend feed (check-ins are mesh-only); owner or SPEC decision | — |
| 2026-11-28 | UAT retest 19:17 (read 12-02) | M2 landscape editors | Accepted | #127, #130 |
| 2026-11-28 | UAT retest 19:17 | m5 Add stand panel; Layers cut off | Accepted | #130 |
| 2026-11-28 | UAT retest 19:17 | Landscape map space | Accepted | #125, #127 |
| 2026-11-28 | UAT retest 19:17 | Map pack status polling; Build button during a build | Accepted | #129 |
| 2026-11-28 | UAT iPhone audit 16:09 | 1 Blocker, 3 Major, 6 Minor, 6 Polish | All accepted. B1 no pinch zoom, M1 pinch on a stand zooms the page 5x, M2 draw modes zoom far out, m3 dvh and safe areas, m5 Add stand panel on SE, p5 → #117 (merged). M3 public pages have no side margin, m1 sign-in oversized, m2 landscape nav, m4 text-size-adjust, m6 sheet heights, p1–p4 (p4 WebKit CSP stylesheet error), p6 → #119 (merged). Retest asked 17:43 UTC: real-iPhone check of B1, M1, M2, m3, m4; the p4 WebKit console line; map pack and Billing (Request #12). Retest came 11-28 19:17 (read 12-02, rows above) | #117, #119 |
| 2026-11-28 | UI Director 15:10 | 12 items | Accepted: items 1–5 and 8–12 → #116; item 6 → #115. Item 7 (phone app screenshots) blocked on the owner running the "App screenshots" workflow. Hero seam at 1280 → #122 (merged). Retest came as UI Director 11-29 15:10 (rows above). Accepted departures: full sheet at 88%, title3 headings, pill about 200–250 wide | #115, #116 |
| 2026-11-28 | UAT 15:09 | MAJOR: map pack build 403 (club_inactive; a paid feature with misleading copy). POLISH: errors shown twice, faint Topo line, basemap not remembered; no save progress. Q: legend | Accepted: paid-state UI (#115) plus Request #12 (active test plan). Errors, Topo line, basemap → #116; save progress → #115; legend restored as "Map key" in #116 | #115, #116 |
| 2026-11-28 | UI Director 02:13 | The map was buried in chrome (owner: "overwhelming with buttons"). The Director set a coverage budget (25% on phones, 15% on desktop) and asked for a pill, an icon stack, a sheet with detents, and auto-hide | Accepted. Pushbacks kept: a 48 handle, not 44; no wind or temperature on the web (CSP); no mesh dot or people toggle on the web. Result: #110 shared spec; #111 web, rest coverage 15.4% / 14.0% / 3.9% at 390 / 500 / 1280; #112 app, rest coverage 23.0% at 390x844. Still pending: phone screenshots, which need the owner to run `app-screenshots.yml` | #110–#112 |
| 2026-11-27 | Owner | "The maps do not work and you cannot draw property lines." The web map had no basemap, and no surface could draw the line | Fixed: live USGS basemap and property-line drawing on the web (#106), a phone draw bar (#107), and stands and areas editing for admins (#108). The CSP img-src now allows the USGS basemap host only, and geolocation=(self) for Find me | #106–#108 |
| 2026-11-27 | UAT retest 22:55 | The club-switch Major is fixed and everything passes. The grey dot was the emulator's touch cursor | Closed. The 1024px home strip is to be confirmed on the next pass | — |
| 2026-11-27 | UI Director 22:02 | Judging screens only on dev | Lighthouse CI added: a11y 100, perf 99–100, best practices 100, SEO 66–69 (dev is noindex). Email-name fallbacks removed. The full on-screen review is pending | #105 |
| 2026-11-27 | UAT retest 18:50 | MAJOR: the previous user's club was kept after sign-out, giving 403s on every admin page | Accepted | #99 |
| 2026-11-27 | UAT retest 18:50 | POLISH: the generic error on a 403 | Accepted: "You don't have access to this club." | #99 |
| 2026-11-27 | UAT retest 14:57 | 3 polish items | Accepted | #92 |
| 2026-11-27 | UI Director review 15:08 | 17 items | Accepted. Pushbacks kept: no live "Out now" on the web (positions are mesh-only); wind and temperature dropped on the web rather than widening the CSP; shell widths 232/88 kept per DESIGN.md; axe instead of Lighthouse (0 violations) | #93–#96 |
| 2026-11-27 | Open (Grok) | Which screen and width show the grey dot and the 1024px strip? Neither reproduces | Asked Grok | — |
| 2026-11-27 | Owner | Rejected SaaS-kit look, then First Light / Tag Board; asked for onX-style research | frontend-design skill added (#84); map-first direction approved (docs/DESIGN.md) | #84 |
| 2026-11-27 | Redesign | Map-first built: logic #85, tokens #86, app #87, admin #88, site #89; all deployed to dev (run 31, smoke green); Grok asked to review | Done | #85–#89 |
| 2026-11-27 | Open (owner) | Dawn scene unused after redesign: delete or reuse? How to see the app on a phone (TestFlight $99 or Android)? | Waiting on owner | — |
| 2026-11-26 | UAT retest 23:03 (deploy 0971fd7) | 0 Blocker/Major; all fix-note items, public pages, headers, dawn, admin pass | Closed | #64–#77 |
| 2026-11-26 | UAT 23:03 | MINOR invite page doesn't name club; POLISH /join no/invalid invite | Accepted: club name in invite fragment (shared encodeJoinUrl, textContent), invalid-invite state | #80 |
| 2026-11-26 | UAT 23:03 | MINOR dawn SVG console errors (ridge Q) | Accepted: ridge() fix + path-parse test (no art change) | #80 |
| 2026-11-26 | UAT 23:03 | MINOR pause button touches hero CTA at 400px; POLISH /pricing desktop gap | Accepted | #80 |
| 2026-11-26 | UAT 23:03 | POLISH admin nav at 400px; sign-out shows expired + keeps hash | Redesign P2 (shell, account menu) | — |
| 2026-11-26 | UAT 23:03 | Q: theme toggle; web stand/area/harvest editing; invite revoke | Toggle in P2; editing = owner question; revoke in P3b | — |
| 2026-11-26 | Redesign progress | P1a tokens #77, P5a app theme #78, P5b app components #79 merged; P1b kit, P5c in progress | — | #77–#79 |
| 2026-11-26 | UI redesign 22:03 (owner: "UI is trash") | Full admin + app redesign: tokens (dark + light), primitives/_kit, shell (sidebar/rail/tabs), page rebuilds, polish, Expo restyle. Brief: docs/UI_REDESIGN.md (P1a) | Accepted, phased P1a→P5. Pushback: 48px min (no 40px sm), sign-in keeps dawn scene, no Crosshair icon, map colours unchanged. First deploy (P1+P2) by 2026-11-28 | P1a in progress |
| 2026-11-26 | UI 21:59 (nav cue, billing dates, focus ring, tables, code copy) | Admin polish | Superseded by redesign (P2/P3) | — |
| 2026-11-26 | Site 22:00 (CSP smoke, trial CTA, 404 shell, contrast, /download beta, pricing cards, phone header, claims) | Public site | Accepted; worker auditing and fixing | ui-review-notes-2200 |
| 2026-11-26 | Owner | Dawn scene background on home and sign-in | Shipped; deer + ridge path fixes deferred | #74 |
| 2026-11-26 | UI review 19:41 (signed-in, seeded club) | Roster copy, Signed in as, focus ring, nav <640px, Stands headings, Harvests export hint | Accepted | club-data PR A |
| 2026-11-26 | UI review 19:41 | Billing plan/price/dates/grace + Manage subscription (portal); My club summary; map-pack estimate without property line; wider tables; email until display name | Accepted | club-data PR B |
| 2026-11-26 | UI review 19:41 | Unknown hash routes; aria-current | Already fixed | #66 |
| 2026-11-26 | UI review 19:41 | Stands-per-area view; display-name prompt | Deferred (backlog) | — |
| 2026-11-26 | UI review 18:38 (run 2) | Reload logout; no-club errors | Already fixed | #58 |
| 2026-11-26 | UI review 18:38 | Billing no-club plans; Create club validation; unknown hash → 404; Back to the app; aria-current; Harvests copy; sending hint | Accepted | club-data PR (queued) |
| 2026-11-26 | UI review 18:38 | Real 404 status | In PR | #63 |
| 2026-11-26 | UI review 18:38 | Code expiry 3 min too short | Accepted: Request #11 (10 min) | — |
| 2026-11-26 | UI review 18:38 | Draft label must not ship to prod | Launch checklist (owner approval) | — |
| 2026-11-26 | UAT 18:56 | All #58 fixes pass; create club, empty states, phone width, sign out OK | Closed | #58, #59 |
| 2026-11-26 | UAT 18:56 | MAJOR: Make an invite fails (GET /clubs/{id}/secret 404 on web-created club) | Accepted | club-data PR (next) |
| 2026-11-26 | UAT 18:56 | MAJOR: Checkout 503 | Expected: Stripe on hold (owner) | — |
| 2026-11-26 | UAT 18:56 | MINOR stale Billing placeholder; POLISH subscription 404 → 200 null | Accepted | club-data PR (next) |
| 2026-11-26 | UAT 18:56 | NOTE: no web editing for stands/areas/property line/harvests | Owner question (web vs app-only) | — |
| 2026-11-26 | UAT retest 17:42 | Earlier fixes pass: SES codes arrive, 404/SPA, legal drafts, branding, validation, first sign-up works, /me/clubs 200 | Closed | #51–#55 |
| 2026-11-26 | UAT retest 17:42 | BLOCKER: returning-user EMAIL_OTP code is 8 digits, UI accepts 6 | Accepted: code length per challenge kind (shared helper) | web PR (next) |
| 2026-11-26 | UAT retest 17:42 | MAJOR: session lost on reload/deep link | Accepted: persist refresh token (localStorage), refresh on load, expired message, return to route | web PR (next) |
| 2026-11-26 | UAT retest 17:42 | MINOR/POLISH: no-club errors on tabs; route jump after failed code; title; double error; /favicon.ico 404 | Accepted | web PR (next) |
| 2026-11-26 | UAT feedback | BLOCKER: sign-in code email never arrives | Accepted: Grok Bot Request #8 (Cognito → SES, verify test inboxes) | — |
| 2026-11-26 | UAT feedback | MAJOR: deep links/unknown paths → raw 403 XML | Accepted: SPA fallback + styled 404 + robots.txt | web PR A |
| 2026-11-26 | UAT feedback | MINOR: no email validation message; first-load 403 | Accepted | web PR A/B |
| 2026-11-26 | UAT feedback | POLISH: no branding; no resend/expiry/spam hint | Accepted | web PR B |
| 2026-11-26 | UI feedback | MUST 1–5: 404 page; silent create-club/invite errors; false "Copied"; input border 1.2:1 | Accepted | web PR A/B |
| 2026-11-26 | UI feedback | SHOULD 6–16: sign-in card/branding/validation, tables at phone width, retry, empty states, route a11y, nav cue, WOFF2 font, offline data, billing gap | Accepted | web PR B |
| 2026-11-26 | UI feedback | Light/high-contrast theme | Deferred to after field test (touches shared tokens) | — |
| 2026-11-26 | UI feedback | Request: dev test account + club for +uitest | Accepted after Request #8; seed test club next | — |

## Rotate later (secrets that travelled by email)

| Secret | Parameter name | Sent | Rotated |
|---|---|---|---|

## Database

- **Decision (coordinator, 2026-11-26): DynamoDB (on-demand, single table) + Cognito (email OTP), all in AWS.** Replaces Supabase: no free-project limit, no pausing, $0 on the always-free tier, managed by Grok Bot via CDK. Permissions move from Postgres RLS into the Lambda API (tested against DynamoDB Local). Grok Bot informed 06:24 UTC.
- The Postgres schema in `supabase/` (PR #5) is superseded: its RLS test cases are ported to API permission tests, then `supabase/` and `database.yml` are removed. `@huntclub/shared` becomes hand-written schemas (single source for StandType, HarvestSex, etc.), no longer generated from SQL.

### Supabase (history)

- **Owner rule (2026-11-26): the coordinator makes database decisions and proceeds without asking.**
- Org "Grok Bot" (dtbdseniylkmipccqskx), free plan. Project `desk` (jvanxotplnwddodwxxcx) belongs to the owner's trading desk: it must stay. **Never modify, pause or delete desk's existing schemas, tables, functions, auth settings or API settings.**
- Plan (coordinator decision): run the hunt club database side by side inside the `desk` project in its own isolated schema `huntclub` (no changes to desk's `public`/`private` objects), until a dedicated free project is available; then move it with pg_dump of that schema. First step: read-only inventory of desk's schemas for name clashes (blocked 06:22 UTC by Supabase API "Bad Gateway"; retry).
- Creating `hunt-club-mesh-dev` (us-east-1) failed: the owner is at the 2-active-free-projects limit; the other project is in an org this connection can't see. Waiting for the owner to pause/delete that one. Until then the schema is tested against local Postgres in CI; not blocking before M8–M10.

## Owner to-dos (non-blocking)

- **Approve `@noble/curves`?** (#327) Phones check the entitlement signature with a small hand-written Ed25519 verify in `packages/shared/src/ed25519.ts` (Hermes has no Ed25519; no new dependency without approval). It is tested against node:crypto and RFC 8032; the audited `@noble/curves` could replace it in one file.
- **Location privacy questions (sent 2026-12-08; proceeding on the defaults in brackets):** (1) new-club default [Exact]; (2) stands under Zone only (**answered** 2026-12-08: an occupied zone is taken, like a taken stand; shipped in #314, see Decisions log); (3) an overdue hunter under Zone only: last zone or exact automatically [leaning exact]; (4) property cap [20]; (5) Zone only only once all members' apps are new enough [yes]; (6) background location for zone updates: OK? (7) parties follow the club policy [yes].
- **TestFlight 0.1.0 (13) went live 2026-12-10 16:30 UTC; Android build still to do:** app changes since build 12 are #327, #328, #330, #333, #335, #337, #338, #339, #341, #345 (map style shared with the app), #348, #350, #351, #356 (permission and Privacy text), #357 and #358. Device checks needed: #348 database turns; #350 startup cleanup and leaving a party inside a club; #351 the refused foreground service path on Android 12+ and 14+; #357 the keyboard on iOS (and Android 15 edge-to-edge resize); #358 the chat banner on Android after upgrading from an older build (old `chat` channel replaced by `chat-messages`). The UI Director was sent these build-13 device checks. Grok Bot was asked (Request #15 thread) to count `entitlement` and `entitlement_unsigned` lines in the club API logs from 16:30 UTC once a build-13 phone in a club with an open plan opens the Club tab.
- **Owner questions (club keys and parties):** (a) Should removing a member from a club also remove the club key (Club QR link) from their phone? (b) Should a full-party join refusal end an open Ask for a Hand?
- **TestFlight build 12:** install and test 0.1.0 (12) (out 2026-12-09 01:49 UTC); it should carry #321–#324.
- **Approve the Android `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS` permission** (#322): Google Play reviews apps that declare it, so the store listing must justify it (alerts and the radio link with the screen off).
- **Decide whether an unknown future CheckIn mode reads as "on the move"** (#323): today such a CheckIn is dropped.
- **Read the reworded Privacy text before release** (#356): it no longer names keys or the AWS region ("Messages", "encrypted, so only your party or club can read them", "the club radio's encryption secret", "their us-east-1 data centers"), and the location permission text now covers an open Ask for a Hand.
- **Legal review (Privacy and Terms, still marked "Draft, pending owner review"; after #300):**
  1. Free hunters load map tiles from our tile server: confirm the wording, and whether tile access logs are kept.
  2. The weather request sends a rounded location to api.weather.gov.
  3. Crash reports (Sentry, on by default, coordinates scrubbed) are not in the policy; the owner must word that section.
  4. Whether a harvest shared under Zone only would be stored in the cloud with only its zone, if harvests are ever uploaded.
  5. Confirm commitment phrases such as "never pass through our servers".
  6. Whether to disclose that mesh packet headers and node names can be heard by nearby radios.

- When Stripe is set up: create monthly ($10) and yearly ($100) prices with the 14-day trial handled by Checkout, enable the Customer Portal (Settings → Billing → Customer portal), and give Grok Bot the keys for SSM `/hunt-club-mesh/dev/stripe-*`.
- Supply a support email (SUPPORT_EMAIL), production domain, member limit, refund/retention terms, and approve Privacy/Terms drafts.

- **Approve the deploy path (blocking the first deploy):** let Grok Bot create a GitHub Actions OIDC deploy role `hunt-club-mesh-github-deploy-dev` (trust: repo Overcastly-AI/hunting-club, GitHub environment `dev` only; may only assume the four CDK bootstrap roles). Alternatives: run `cdk deploy` from your own machine or AWS CloudShell, or allow the CDK assets bucket in Grok Bot's VPC endpoint policy.

- **Stripe account (needed to take club payments, Milestone 9):** create a Stripe account in test mode. Then Grok Bot (via a numbered request) creates the test price, the SSM parameters `/hunt-club-mesh/dev/stripe-api-key` and `/hunt-club-mesh/dev/stripe-webhook-secret`, and a thin-event webhook destination pointing at the `StripeWebhookUrl` stack output.
- **Delete one PR comment by hand** (the tool keeps re-adding an AI footer): https://github.com/Overcastly-AI/hunting-club/pull/7#issuecomment-7188280309


- **Open or closed source (needed before the app ships):** Meshtastic protobufs are GPL-3.0 with no app exception. Closed-source app + bundled protobufs conflicts with the license; open-sourcing the app (GPL-3.0) resolves it and the cloud can stay proprietary.
- Optional: allow running `meshtasticd --sim` in the agent environment (blocked by sandbox policy) so agents can test against a simulated radio.

- Set the GitHub default branch to `main` (repo Settings → Branches).
- Open decisions listed in `docs/SPEC.md`.
- Real-radio testing when milestones 2+ land (agents can't reach hardware).
