# @huntclub/club-data

The club cloud data layer behind the Lambda API (docs/SPEC.md, "Clubs and subscriptions" and
"Cloud data"): one on-demand DynamoDB table shared by every club, the repository that reads and
writes it, and the authorization rules. Free users never reach any of this.

Replaces the Postgres schema and RLS policies from PR #5 (`supabase/`, removed). Every rule those
enforced is enforced here and tested on DynamoDB Local (mapping below).

| File                   | What                                                                                                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/table.ts`         | Key names of the live table `hunt-club-mesh-dev` (`TABLE_KEYS`, `GSIS`, `TTL_ATTRIBUTE`, `PARTITION_PREFIXES`): the single source infra and this package import. `src/localTable.ts` derives the DynamoDB Local table from it. |
| `src/items.ts`         | How each entity is keyed (the layout below).                                                                                                                                                                                   |
| `src/authz.ts`         | Who may do what: one policy table, used by every operation.                                                                                                                                                                    |
| `src/repository/`      | Operations per entity. Every write has a condition expression; multi-item rules use one `TransactWriteItems`.                                                                                                                  |
| `src/plans.ts`         | **Placeholder** plans (member limit 50) until the owner decides limits (SPEC open decision).                                                                                                                                   |
| `src/testing/world.ts` | Test fixtures (two seeded clubs, users by name, a controllable clock).                                                                                                                                                         |

Entity shapes, enums and validation rules come from `@huntclub/shared` (zod schemas), the single
source for the app, web admin and Lambdas.

## Use

```ts
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createClubData, DOCUMENT_CLIENT_OPTIONS, SERVICE, userActor } from '@huntclub/club-data';

const data = createClubData({
  client: DynamoDBDocumentClient.from(new DynamoDBClient({}), DOCUMENT_CLIENT_OPTIONS),
  tableName: process.env.CLUB_TABLE!,
});
await data.listStands(userActor(cognitoSub), clubId); // throws ClubDataError('forbidden') for non-members
await data.applyStripeEvent(SERVICE, event); // 'applied' | 'duplicate'
```

Every operation takes the caller first: `userActor(sub)` from the verified Cognito token, `SERVICE`
inside trusted Lambdas (webhook, provisioning, map packs), or `ANONYMOUS`. Failures throw
`ClubDataError` with a `code` from `CLUB_API_ERRORS` (`@huntclub/shared`).

## Access rules

- Members, and guests whose pass hasn't expired, read their own club: club, roster, properties, stands, zones, map packs.
- Admins update the club and manage properties, stands, zones, invites and the roster; only admins read or write the club secret (radio key).
- Members edit only their own name, initials and radio, and may leave (Leave club). A club always keeps one admin: its only admin can't leave while anyone else is on the roster (`sole_admin`, naming the club, the shared `leaveClubBlock`) or alone (`last_admin`: delete the club instead).
- Harvests: the hunter's own always; the rest of the club only while `shared`; admins may remove shared ones.
- Subscriptions: admins read their club's. Only the service writes subscriptions, Stripe events and plans, writes map packs, and creates or deletes clubs. A club's admins also delete it (Delete club), refused with `plan_active` while its plan still bills (trialing, active or past due: the shared `planKeepsClub`). Anyone (even signed out) lists active plans.
- Operators (the product owner: Cognito subs on the SSM allow-list `/hunt-club-mesh/<env>/operator-subs`, `src/operators.ts`) read the operator views (`listContactMessages`); `getOperatorStatus` says whether the caller is one. Club admins are not operators, and being one gives no club rights. `isInternalClub` marks clubs to leave out of metrics (Stripe test mode, or an operator's).
- Joining is `redeemInvite(token, profile)`: one transaction checks invite expiry and uses, the subscription status and plan, the seat limit (guests don't count), and duplicate membership.
- Properties, stands and zones get a `meshId` (uint32, per club and kind, never reused, never changed), by the shared rule in `@huntclub/shared` `meshIds.ts`: counted from 1 by an atomic counter, or, for a place a phone made offline, the derived id it proposes (top half of uint32), claimed by a guard item. A derived id another place already claimed gets a counted id instead. Clients can never set a counted id.

## Item layout

`PK`/`SK` are the table keys; `GSI1PK`/`GSI1SK` the one (overloaded) global secondary index
`GSI1`; `expiresAt` is the TTL attribute. Entities carry `expiresAt` as an ISO timestamp; items
store it only as epoch seconds in that attribute. `<club>` is the club id. Billing items
(subscription, Stripe events, the Stripe-subscription guard) live in their own `SUBSCRIPTION#` /
`STRIPE_EVENT#` partitions, the only ones the webhook's IAM policy (`dynamodb:LeadingKeys`)
allows, so the webhook's transaction checks neither the club nor the plan.

Properties (Milestone 15): a property write reads the club's other properties and zones, checks the
shared `propertyProblem` and the per-club cap, and lands only if the club item's `propertyVersion` is
still the one read (a concurrent write makes it read again). A club stored before properties keeps
its line as `boundary` / `acreage` on the club item until its first read or write moves it, in one
transaction conditioned on the line still being there, into its first property (named after the club,
mesh id 1) and gives its map packs that property's id. Club reads add `acreage` (the sum of the
properties') and `boundary` (the first property's line, for app versions from before properties).

| Entity                                                                   | PK                     | SK                            | GSI1PK                | GSI1SK             | TTL               |
| ------------------------------------------------------------------------ | ---------------------- | ----------------------------- | --------------------- | ------------------ | ----------------- |
| Club (+ seat counters `seats`, `admins`; `propertyVersion`)              | `CLUB#<club>`          | `CLUB`                        |                       |                    |                   |
| Club secret                                                              | `CLUB#<club>`          | `SECRET`                      |                       |                    |                   |
| Subscription (followed one, + `stripeSubscriptionIds`, `billingVersion`) | `SUBSCRIPTION#<club>`  | `SUBSCRIPTION`                |                       |                    |                   |
| Member                                                                   | `CLUB#<club>`          | `MEMBER#<user>`               | `USER#<user>`         | `CLUB#<club>`      | guest pass expiry |
| Property                                                                 | `CLUB#<club>`          | `PROPERTY#<id>`               |                       |                    |                   |
| Zone                                                                     | `CLUB#<club>`          | `AREA#<id>` (kept from areas) |                       |                    |                   |
| Stand                                                                    | `CLUB#<club>`          | `STAND#<id>`                  |                       |                    |                   |
| Mesh id counter                                                          | `CLUB#<club>`          | `MESHID#<KIND>`               |                       |                    |                   |
| Derived mesh id claim                                                    | `CLUB#<club>`          | `MESHCLAIM#<KIND>#<mesh id>`  |                       |                    |                   |
| Harvest (shared)                                                         | `CLUB#<club>`          | `HARVEST#<id>`                |                       |                    |                   |
| Map pack                                                                 | `CLUB#<club>`          | `MAPPACK#<id>`                |                       |                    |                   |
| Invite                                                                   | `INVITE#<token>`       | `INVITE`                      | `CLUB#<club>#INVITES` | `INVITE#<id>`      | invite expiry     |
| Plan                                                                     | `PLAN#<plan>`          | `PLAN`                        | `PLANS`               | `PLAN#<plan>`      |                   |
| Stripe event                                                             | `STRIPE_EVENT#<evt>`   | `STRIPE_EVENT`                |                       |                    |                   |
| Stripe subscription (guard and its state)                                | `SUBSCRIPTION#<sub_…>` | `STRIPE_SUBSCRIPTION`         |                       |                    |                   |
| Removal record (an admin removed this user at `removedAt`)               | `CLUB#<club>`          | `REMOVED#<user>`              |                       |                    |                   |
| Account (`clubsCreated`, `trialClubId`, `trialUsedAt`)                   | `USER#<user>`          | `USER`                        |                       |                    |                   |
| Site contact message (site-forms Lambda; no TTL)                         | `CONTACT#<id>`         | `CONTACT`                     | `SITE_FORMS#CONTACT`  | `<createdAt>#<id>` |                   |

TTL deletion is lazy (it can lag by days), so expiry is always checked in code; TTL only cleans up.

## Access patterns

| #   | Pattern                                                      | Who                                   | How                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --- | ------------------------------------------------------------ | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Get a club                                                   | member                                | GetItem `CLUB#<club>` / `CLUB`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 2   | My clubs                                                     | signed-in user                        | Query GSI1 `USER#<user>`, then GetItem each club; expired guest passes filtered out                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 3   | Caller's membership (every authorization check)              | all                                   | GetItem `CLUB#<club>` / `MEMBER#<user>` (consistent)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 4   | Roster                                                       | member                                | Query `CLUB#<club>`, `begins_with(SK, 'MEMBER#')`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 5   | Add member / change role / remove / leave                    | admin (remove: also self, Leave club) | TransactWriteItems: member item + seat counters on the club item (`admins > 1` when an admin goes); an admin's remove also puts `REMOVED#<user>`. An admin leaving first reads the roster (Query `CLUB#<club>`, `begins_with(SK, 'MEMBER#')`) for `leaveClubBlock`                                                                                                                                                                                                                                                                                                                                                                                |
| 6   | Edit own profile                                             | self or admin                         | UpdateItem member, `attribute_exists`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| 7   | Club secret read / reset                                     | admin                                 | GetItem / Update `SECRET` (`keyVersion + 1`) with a club ConditionCheck                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 8   | Properties / stands / zones / harvests / map packs of a club | member                                | Query `CLUB#<club>`, `begins_with(SK, 'STAND#' …)`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 9   | Create stand or zone                                         | admin                                 | UpdateItem `ADD lastValue 1` on the counter (atomic mesh id), then TransactWriteItems: put + club check (+ zone check for stands); a proposed derived id instead puts its claim guard in the transaction (taken: counter)                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 10  | Delete zone / stand                                          | admin                                 | DeleteItem, then clear `zoneId` / `standId` on referencing stands and harvests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 11  | Log / edit a harvest                                         | the hunter                            | TransactWriteItems: harvest + active-membership ConditionCheck (+ stand/zone checks)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| 12  | Invites of a club                                            | admin                                 | Query GSI1 `CLUB#<club>#INVITES`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 13  | Revoke an invite                                             | admin                                 | Query GSI1 `CLUB#<club>#INVITES` / `INVITE#<id>`, DeleteItem `INVITE#<token>`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| 14  | Redeem an invite                                             | signed-in user                        | GetItem invite by token; TransactWriteItems: invite `uses + 1` (unexpired, uses left), subscription ConditionCheck (entitled status, same plan), member put (no active membership), `REMOVED#<user>` ConditionCheck (none, or `removedAt` ≤ the invite's `createdAt`), club `seats + 1` (`seats < limit`)                                                                                                                                                                                                                                                                                                                                         |
| 15  | Active plans                                                 | anyone                                | Query GSI1 `PLANS`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 16  | Subscription of a club                                       | admin                                 | GetItem `SUBSCRIPTION#<club>` / `SUBSCRIPTION`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| 17  | Apply a Stripe event                                         | service (webhook)                     | GetItem the club item and each of its known `SUBSCRIPTION#<sub_…>` items; TransactWriteItems, billing partitions only: put `STRIPE_EVENT#<evt>` (not exists, else `duplicate`), put `SUBSCRIPTION#<sub_…>` with its state (same club), put `SUBSCRIPTION#<club>` following the chosen subscription (`billingVersion` unchanged, else re-read and retry)                                                                                                                                                                                                                                                                                           |
| 18  | Delete a club                                                | service; admin (Delete club)          | Query `CLUB#<club>` (members, places, mesh id counters and claims, harvests, map packs and their build lock, removal records, secret, the club item) + GSI1 `CLUB#<club>#INVITES` (the `INVITE#<token>` items) and its map pack files. The service: BatchWriteItem deletes, its billing items too. An admin: GetItem `SUBSCRIPTION#<club>` (refused `plan_active` while it bills), then DeleteItem each, the club item and last their own membership; billing items stay (the club API never writes billing partitions; they name no person). The creator's `USER#<user>` keeps `clubsCreated` and its trial, which are per account, not per club |
| 19  | Create a club / start Checkout                               | service (for the caller) / admin      | Create: the club's TransactWriteItems also updates `USER#<user>` `clubsCreated + 1` (`< CLUBS_PER_USER_MAX`, else `club_limit`). Checkout: GetItem club, `SUBSCRIPTION#<club>`, creator's `USER#<user>`; the trial is taken by TransactWriteItems: `SUBSCRIPTION#<club>` ConditionCheck (none), club `trialUsedAt`, creator `trialClubId` (none, or this club)                                                                                                                                                                                                                                                                                    |
| 20  | Site contact messages, newest first, paged                   | operator                              | Query GSI1 `SITE_FORMS#CONTACT`, `ScanIndexForward: false`, 25 a page; the page's `LastEvaluatedKey` goes back as an opaque cursor, checked to be a contact message's keys                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

## Tests

```sh
npm test -w @huntclub/club-data                      # unit tests (policy matrix, table definition)

docker run --rm -p 8000:8000 amazon/dynamodb-local:3.3.2
npm run test:db -w @huntclub/club-data               # every rule against DynamoDB Local
```

`DYNAMODB_ENDPOINT` overrides `http://localhost:8000`. Each test file creates and drops its own
table. CI runs both (`.github/workflows/ci.yml`, job "Club data (DynamoDB Local)").

### Ported pgTAP tests

Every case in the former `supabase/tests/database/*.sql` has a Jest test with the same intent:

| pgTAP file                               | Cases | Jest file                         |
| ---------------------------------------- | ----- | --------------------------------- |
| `00_schema.test.sql`                     | 22    | `schema.db.test.ts`               |
| `10_clubs_and_secrets.test.sql`          | 16    | `clubs-and-secrets.db.test.ts`    |
| `20_club_members.test.sql`               | 17    | `members.db.test.ts`              |
| `30_billing_and_service_tables.test.sql` | 17    | `billing.db.test.ts`              |
| `40_invites_zones_stands.test.sql`       | 19    | `invites-zones-stands.db.test.ts` |
| `45_mesh_ids.test.sql`                   | 10    | `mesh-ids.db.test.ts`             |
| `50_harvests.test.sql`                   | 14    | `harvests.db.test.ts`             |
| `60_redeem_invite.test.sql`              | 21    | `redeem-invite.db.test.ts`        |

Postgres-only checks became their DynamoDB equivalents: "RLS on every table" → every operation
refuses anonymous callers; "index on club_id" → club-owned items share the club partition;
"helpers not in public" → internal lookups aren't exported; "security definer / search_path" on
`redeem_invite` → concurrent redemptions never exceed the member limit or max uses.
