# @huntclub/api

The Lambda handlers of the club backend: the club API, the Stripe webhook and the site forms
(behind Function URLs), the map-pack builder (invoked on demand) and the TileJSON mirror. Each
`infra/lambda/<name>/index.ts` is a thin entry point that reads configuration from env vars, builds
its handler once per container, and lets esbuild bundle it. `infra` is the only dependent.

| File                    | What                                                                                                         |
| ----------------------- | ------------------------------------------------------------------------------------------------------------ |
| `src/clubApi.ts`        | Club API routes over `@huntclub/club-data` (permissions are club-data's authz).                              |
| `src/stripeWebhook.ts`  | Stripe webhook: verify signature, thin event → re-fetch subscription → `applyStripeEvent`.                   |
| `src/auth.ts`           | Cognito access-token verification (`aws-jwt-verify`): signature, issuer, client id, `token_use`.             |
| `src/billing.ts`        | Narrow Stripe interface, event → subscription mapping, Checkout Session creation.                            |
| `src/router.ts`         | Tiny router; every `:param` must be a UUID (nothing else reaches a table key).                               |
| `src/errors.ts`         | Error code → HTTP status (exhaustive over `CLUB_API_ERRORS`).                                                |
| `src/siteForms.ts`      | The public site's beta list and contact forms (no sign-in): cap, honeypot, shared schema, rate limit, store. |
| `src/geocode.ts`        | The geocode route's Census call: timeout, `{label, lat, lon}` only, private caching headers.                 |
| `src/mapPackBuilder.ts` | Builds a club's map pack (one PMTiles archive of its property) with `@huntclub/pmtiles`.                     |
| `src/tileJson.ts`       | Refreshes the tile host's copy of OpenFreeMap's TileJSON.                                                    |

## Club API

Paths are `API_PATHS` in `@huntclub/shared`, and `createClubApiClient` there is the typed client for them. Every route needs `Authorization: Bearer <Cognito access token>` except `GET /plans`. Bodies are
JSON, validated with the `@huntclub/shared` schemas. Errors are
`{ "error": { "code", "message" } }` with `code` from `CLUB_API_ERRORS`.

| Method and path                                              | Who                                   | Body / result                                                                                                                                                                                                                                                                    |
| ------------------------------------------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /plans`                                                 | anyone                                | active plans                                                                                                                                                                                                                                                                     |
| `GET /me/clubs`                                              | signed in                             | `[{ club, membership }]`                                                                                                                                                                                                                                                         |
| `POST /clubs`                                                | signed in                             | `ClubCreateRequest` → club (caller is first admin; features stay locked until a subscription is active)                                                                                                                                                                          |
| `GET`, `PATCH /clubs/:clubId`                                | member / admin                        | club / `ClubUpdate`                                                                                                                                                                                                                                                              |
| `GET /clubs/:clubId/members`                                 | member                                | roster (nobody adds anyone: people join by redeeming an invite)                                                                                                                                                                                                                  |
| `PATCH /clubs/:clubId/members/:userId`                       | self or admin                         | `MemberProfileUpdate`                                                                                                                                                                                                                                                            |
| `PUT /clubs/:clubId/members/:userId/access`                  | admin                                 | `MemberAccessUpdate` (409 `last_admin`)                                                                                                                                                                                                                                          |
| `DELETE /clubs/:clubId/members/:userId`                      | self or admin                         | 204                                                                                                                                                                                                                                                                              |
| `GET`, `POST /clubs/:clubId/invites`, `DELETE …/:inviteId`   | admin                                 | invites / `InviteCreate` / 204                                                                                                                                                                                                                                                   |
| `POST /invites/redeem`                                       | signed in                             | `RedeemInviteRequest` → membership                                                                                                                                                                                                                                               |
| `GET`, `POST /clubs/:clubId/stands`, `PATCH`, `DELETE …/:id` | member / admin                        | `meshId` is server-assigned                                                                                                                                                                                                                                                      |
| same for `/properties`, `/zones` and `/harvests`             | member / admin (harvests: the hunter) | properties: 400 in the shared `propertyProblem` words (overlap, a zone left outside, the per-club cap)                                                                                                                                                                           |
| `GET /clubs/:clubId/map-packs`                               | member                                |                                                                                                                                                                                                                                                                                  |
| `GET`, `PUT /clubs/:clubId/secret`                           | admin                                 | `{ channelKey: base64 }` (`ClubSecretPutRequest`)                                                                                                                                                                                                                                |
| `GET /clubs/:clubId/entitlement`                             | member                                | `Entitlement`: status, paid-through, `featuresUntil` (paid-through + grace); cached by phones                                                                                                                                                                                    |
| `GET /clubs/:clubId/subscription`                            | admin                                 | subscription                                                                                                                                                                                                                                                                     |
| `POST /clubs/:clubId/checkout`                               | admin                                 | `{ planId }` → `{ url }` (503 `not_configured` until the plan has a Stripe price)                                                                                                                                                                                                |
| `GET /clubs/:clubId/geocode?q=`                              | member                                | the web admin's street address search: `{ results: [{ label, lat, lon }] }` from the Census `onelineaddress` (`GeocodeQuerySchema`: a street address, 200 chars at most; 6 s timeout, then 502 `upstream`; `Cache-Control: private, max-age=86400`). The address is never logged |

## Stripe webhook

Thin events, verified with `stripe.parseEventNotification` over the raw body. Handled:
`v1.checkout.session.completed`, `v1.customer.subscription.*`, `v1.invoice.paid`,
`v1.invoice.payment_failed`. Each re-fetches the subscription and applies its current state
(club and plan from the metadata the Checkout Session put there). Bad signature: 400. Stripe or
database failure: 500 (Stripe retries). Permanent data problems: 200 with `outcome: rejected`
(logged). Ignored types: 200.

## Tests

```sh
npm test -w @huntclub/api                       # unit
npm run test:db -w @huntclub/api                # handlers end to end on DynamoDB Local
```

`test:db` needs DynamoDB Local on `localhost:8000`: start it as in
[`packages/club-data/README.md`](../club-data/README.md#tests).

No network: tokens come from a local test user pool (`src/testing/jwt.ts`, JWKS preloaded into
the verifier), webhook signatures from Stripe's own `generateTestHeaderString`, and Stripe API
calls from a fake `StripeApi`.
