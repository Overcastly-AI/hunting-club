# Metrics

The weekly metrics snapshot (product order item 6, P0), in the daily "Hunt Club Mesh status" email. The definitions below are Product's, word for word; the sections after them say how each number is counted, where it lives and what it costs.

## Item 6, as Product wrote it

ITEM 6 (P0): Weekly metrics snapshot, in the daily status email
What: a scheduled job (use the existing EventBridge Scheduler) that computes the numbers below and writes one JSON item per week (and per day for the last day). Add a "METRICS" block to the daily "Hunt Club Mesh status" email, and an admin-only JSON endpoint behind the existing sign-in. Write the definitions below into docs/METRICS.md, word for word.
Numbers, each split live vs test and with internal excluded:

- waitlist signups (from B1), account signups, clubs created, setup-complete clubs
- trials started, trial-to-paid (clubs whose trial ended in the period and paid, divided by clubs whose trial ended in the period, counted at trial end plus 3 days), paid clubs, MRR
- active clubs 7-day and 28-day, member retention week 4, paid club retention at 1, 3 and 12 months

Definitions:

- Active club (28 days) = subscription trialing or active AND at least 2 distinct users with a club_active_day in the last 28 days. 7-day version the same.
- Setup-complete club = at least one property line, one stand and one member who joined through an invite.
- Active club retention at week N = of clubs first active in week 0, the share active in week N.
- Member retention week 4 = of members who joined in week 0, the share with a club_active_day in week 4.

Acceptance:

- Against a seed of 3 fake clubs on dev with known actions, every number matches a hand count (include the table in your reply).
- Empty weeks show 0, not an error. The job costs under 1 cent a month.
- Nothing in the snapshot can identify a person.

Also from item 9: pilot (comp) clubs count as active clubs but are excluded from trial-to-paid, paid clubs and MRR; report "pilot clubs" and "pilot to paid" separately.

## How it runs

- **The job.** The `Metrics` Lambda (`infra/lambda/metrics`, logic in `@huntclub/api` `metrics.ts` and club-data `repository/metrics.ts`) runs once a day at 06:17 UTC on its own EventBridge rule (`METRICS_SCHEDULE`, beside the comp-plans rule). It counts the last whole UTC day and the week to date that holds it (weeks start on Sunday, as the harvest report's do) and writes two items: the day's, and the week's (rewritten each day until the week is whole, so each week ends as one item). It sends nothing: there is no SES and no email code.
- **The endpoint.** `GET /operator/metrics` on the club API, behind the existing sign-in, answers operators only (club-data `authorizeOperator`; 403 for anyone else, club admins included): the latest day and week snapshots (`null` before the first run) and `text`, their METRICS block.
- **The daily status email.** The coordinator sends it by hand from Gmail and pastes the METRICS block from the endpoint's `text`. Signed in to the web admin as an operator, open the Operator area, copy its `GET /operator/me` request from the browser's Network panel as cURL, change the path to `/operator/metrics`, and run it piped to `jq -r .text`. The block is `formatMetricsReport` in `@huntclub/shared` `metrics.ts` (the week to date, then the day; one line per number, live first, test after).

## How each number is counted

All times are UTC. "In the period" is from the first day's start to the last day's end. "At the end" is the end of the last day counted, and is the same in the day's and the week's snapshot.

**Live, test, internal.** A club is test when its Stripe subscription, or any of its events, is test mode (`livemode` false); its numbers go in `test`. Internal is left out of both: a club or account on the internal-accounts list (`/hunt-club-mesh/<env>/internal-accounts`), a club made by an internal account (its `club_created` is internal), an operator's or internal account's own events in a live club (an operator looking in is never one of its users), and a beta-list address that is listed or a `+uitest` / `+huntclubuat` address (`isInternalEmail`). Accounts and the beta list have no Stripe mode, so their `test` is always 0.

| Number | Counted as |
| --- | --- |
| Waitlist signups | Beta-list sign-ups (B1) made in the period. |
| Account signups | `account_created` in the period: on the day Cognito made the account. |
| Clubs created | `club_created` in the period. |
| Setup-complete clubs | Clubs whose setup completed in the period: the moment the last of their first property line, first stand and first member who joined through an invite happened. |
| Trials started | Clubs with `trial_started` in the period. |
| Trial to paid | Clubs whose trial end plus 3 days falls in the period (the trial end is the subscription's `trialEndsAt`, else the trial start plus 14 days); paid when its first payment (`subscription_activated`, `firstPaidAt`) came by then. A share: paid of judged. Pilot clubs (ever given a pilot plan) are left out. |
| Pilot to paid | Pilot clubs whose first Stripe payment came in the period, after their pilot plan. |
| Paid clubs | At the end: clubs on a Stripe plan that is `active` or `past_due` (in grace). A club on a pilot plan is not paid; a former pilot club that now pays is. |
| MRR | At the end, in cents: each paid club's monthly price, or its yearly price over 12 (`CLUB_PRICING`), summed and rounded. Pilot plans bring nothing. |
| Pilot clubs | At the end: clubs on a pilot plan that has not ended. |
| Active clubs (7 and 28 days) | At the end: subscription `trialing` or `active` (a pilot plan is active) and at least 2 distinct accounts with a `club_active_day` in the last 7 or 28 days. |
| Member retention week 4 | Week 4 is the 7 days ending at the end; week 0 the 7 days that ended 28 days before it. Of the members who joined through an invite in week 0 (club and account), the share with a `club_active_day` in that club in week 4. |
| Active club retention week 4 | Of the clubs whose first `club_active_day` was in week 0, the share that is an active club (7 days) at the end. |
| Paid club retention month 1, 3, 12 | A month is 30 days. Of the clubs whose first payment came in the 30 days that ended N months before the end, the share paid at the end. |

A share is `count` of `of`; with no one to count it is 0 of 0 and the block shows 0%. A week with nothing in it is all 0, never an error.

## Where it is stored

In the shared club table, Queries and GetItems only, never a Scan (club-data README, access pattern 27):

| Item | PK | SK |
| --- | --- | --- |
| Day snapshot | `METRICS#DAY` | `<YYYY-MM-DD>` |
| Week snapshot | `METRICS#WEEK` | `<first day, a Sunday>` |
| Club facts (one per club; TTL 400 days after its last event) | `METRICS#CLUBS` | `<club>` |
| The job's cursor (last day folded) | `METRICS#STATE` | `CURSOR` |

The numbers come from the product events (`EVENTS#<day>`, #453 and the billing events of #457 and #458), the club's billing item (`SUBSCRIPTION#<club>`: `firstPaidAt`, `trialEndsAt`, `compGrantedAt`, `source`, `interval`, `livemode`) and the beta list's GSI1 partition (`SITE_FORMS#WAITLIST`).

- Each run reads the last 35 days of events (one Query per day partition: the windows and week 0), folds them into the **club facts** (per club, the earliest club made, property line, stand, invite join, active day, trial, payment and pilot plan, and whether it is internal or test), and reads the billing item of each club that ever trialed, paid or had a pilot plan, or that has two active users. Folding keeps the earliest of each, so folding a day twice changes nothing.
- The facts are why a run never reads a year of events: the 12-month retention and setup-complete need history, and the facts keep it. The first run (no cursor) folds every retained day (400 Queries, once); a run after a gap folds every day since the cursor.
- Events are kept 400 days (TTL), so nothing older is ever counted; the numbers start with the product events (#453). An event that lands on a day more than 35 days back after that day was counted is not counted (Stripe's late events come within days).
- A snapshot holds counts, cents and days only (a strict schema, `MetricsSnapshotSchema`): never an id, a userHash, an email or a name. The facts hold club ids, never an account.
- IAM (`infra/src/stacks/api-stack.ts`): the metrics Lambda may only Query `EVENTS#*`, GetItem `SUBSCRIPTION#*`, Query GSI1's `SITE_FORMS#WAITLIST`, and GetItem, Query and PutItem `METRICS#*`. It reads one plain SSM parameter (the internal-accounts list) and no secret.

## Hand count

The seed (club-data `src/__tests__/metricsSeed.ts`, its hand count `metricsExpected.ts`) is three fake live clubs with known actions (Alder, Birch, Cedar), a Stripe test-mode club (Dogwood) and an internal club on the internal-accounts list (Elm), written as the items their writers store. The job runs on 2026-12-13 at 06:17 UTC: the day is Saturday 2026-12-12, the week Sunday 2026-12-06 to 2026-12-12. The same suite runs on the in-memory table (`metrics.test.ts`) and on DynamoDB Local (`metrics.db.test.ts`).

- **Alder**: paid yearly since 2025-12-02 (trial from 2025-11-18), canceled 2026-11-01, on a pilot plan since 2026-11-02 (open). Members alder-1 (active 12-12), alder-3 (joined 11-12, active 11-20); an operator's active day on 12-12.
- **Birch**: made 11-20, trial 11-20 to 12-04, paid yearly 12-04; property line 12-08, stand 12-10, birch-2 joined through an invite 12-12; birch-1 and birch-2 active 12-12.
- **Cedar**: made 11-09 and first active that day; pilot plan 11-10 to 11-20; cedar-2 joined 11-10, cedar-3 11-11; trial 11-22 to 12-06, paid monthly 12-06; cedar-1 and cedar-2 active 12-11.
- **Dogwood** (test mode, made by a `+uitest` account): made, trial and property line 12-07; stand and dogwood-2's join 12-08; both active 12-08; trialing.
- **Elm** (internal): made, trial 12-08; two accounts active 12-09; trialing. Counted nowhere.
- Accounts hunter-1 (12-06 00:00) and hunter-2 (12-12); internal accounts dogwood-1 and elm-1. Beta list: 12-01, 12-07, 12-09 (listed address), 12-10 (`+uitest`), 12-12.

| Number | Day live | Day test | Week live | Week test | Why |
| --- | --- | --- | --- | --- | --- |
| Waitlist signups | 1 | 0 | 2 | 0 | 12-07 and 12-12; the listed and `+uitest` ones left out |
| Account signups | 1 | 0 | 2 | 0 | hunter-1, hunter-2; dogwood-1 and elm-1 internal |
| Clubs created | 0 | 0 | 0 | 1 | Dogwood (test); Elm internal |
| Setup-complete clubs | 1 | 0 | 1 | 1 | Birch on 12-12 (its first invite join); Dogwood 12-08 (test) |
| Trials started | 0 | 0 | 0 | 1 | Dogwood (test); Elm internal |
| Trial to paid | 0 of 0 | 0 of 0 | 1 of 1 | 0 of 0 | Birch: ended 12-04, judged 12-07, paid; Cedar (judged 12-09) is a pilot club, left out |
| Pilot to paid | 0 | 0 | 1 | 0 | Cedar paid 12-06 after its pilot plan |
| Paid clubs | 2 | 0 | 2 | 0 | Birch, Cedar; Alder is on a pilot plan |
| MRR (cents) | 1833 | 0 | 1833 | 0 | Birch 10000 / 12 + Cedar 1000 = 1833.33 |
| Pilot clubs | 1 | 0 | 1 | 0 | Alder |
| Active clubs (7 days) | 2 | 1 | 2 | 1 | Birch, Cedar; Dogwood (test); Alder has one member and an operator |
| Active clubs (28 days) | 3 | 1 | 3 | 1 | and Alder (alder-1, alder-3; pilot plans count) |
| Member retention week 4 | 1 of 3 | 0 of 0 | 1 of 3 | 0 of 0 | joined 11-08 to 11-14: alder-3, cedar-2 (active 12-11), cedar-3 |
| Active club retention week 4 | 1 of 1 | 0 of 0 | 1 of 1 | 0 of 0 | Cedar, first active 11-09, active now |
| Paid club retention month 1 | 0 of 0 | 0 of 0 | 0 of 0 | 0 of 0 | nobody first paid 10-14 to 11-12 |
| Paid club retention month 3 | 0 of 0 | 0 of 0 | 0 of 0 | 0 of 0 | nobody first paid 08-15 to 09-13 |
| Paid club retention month 12 | 0 of 1 | 0 of 0 | 0 of 1 | 0 of 0 | Alder first paid 2025-12-02, on a pilot plan now |

## Cost

Estimated at us-east-1 on-demand prices (DynamoDB $0.125 per million read request units and $0.625 per million write request units; Lambda arm64 $0.0000133 per GB-second and $0.20 per million requests; a scheduled EventBridge rule is free), without any free tier:

| Per month (30 runs) | Units | Cost |
| --- | --- | --- |
| Reads: 35 day Queries (0.5 RRU each while a day is under 4 KB), the facts Query, the cursor, the beta list, one consistent GetItem per billing club (say 50) | about 70 RRU a run, 2,100 | $0.0003 |
| Writes: two snapshots (about 2 KB each), the cursor, the facts that changed (say 10) | about 15 WRU a run, 450 | $0.0003 |
| Lambda: 256 MB for about 2 s, 30 requests | 15 GB-s | $0.0002 |
| Storage: about 1 MB of snapshots a year, plus the facts | | under $0.0003 |
| The first run's backfill (400 Queries, once) and operator reads of the endpoint (2 Queries each) | | under $0.0001 |
| **Total** | | **about $0.001 (0.1 cent)** |

Under the 1-cent target with room: it stays under it while the 35 days of events read each run stay under about 19 MB (one RRU reads 8 KB eventually consistent; about 50,000 events, or some 150 clubs with 10 members active every day). Past that, the next step is to Query only the event kinds the windows need in each day.
