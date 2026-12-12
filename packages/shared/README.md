# @huntclub/shared

Domain types, constants, zod schemas and pure logic shared by the app, the web admin, the public site, infra and the Lambdas: the place a definition goes when more than one workspace needs it ([`docs/QUALITY_BAR.md`](../../docs/QUALITY_BAR.md) section 1). Protocol code goes in `packages/mesh` and hunting rules in `packages/core` instead.

## Entry points

- `.` (`src/index.ts`): everything below that is safe in any bundle, for example the domain enums (`enums.ts`), club entities and their schemas (`club.ts`), the club API's wire format (`api.ts`, `apiPaths.ts`) and its typed client (`apiClient.ts`), sunrise and sunset (`sun.ts`), map layers and units.
- Subpaths for narrow imports, so a small bundle (a site page script, the Expo config) does not pull in the rest: `./app` (`APP_NAME`, app IDs, domains), `./cloud` (each environment's public identifiers), `./limits`, `./pricing`, `./maps`, `./tileHost`, `./siteForms`, `./siteAnalytics`, `./shareLinks`, `./qr`, `./schema-runtime` and more (see `exports` in `package.json`).
- React hooks shared by the app and the web: `./useCooldown`, `./useCodeEntry`, `./useLatest`, `./useTileHost`.
- Tests only: `./testing` and `./memoryClub` (the one in-memory club service behind the app's and the web's tests and the web admin's dev-only demo; never in a production build). `./jobs` reads [`docs/JOBS.md`](../../docs/JOBS.md) in Node for the job tests.

Used by every other workspace: `app`, `web`, `site`, `infra`, `e2e`, `packages/api`, `club-data`, `core` and `mesh`. It depends on `@huntclub/design` and `@huntclub/pmtiles` only.

## Scripts

```sh
npm test -w @huntclub/shared   # Jest
npm run typecheck -w @huntclub/shared
npm run lint -w @huntclub/shared
```

## Rules

- One source of truth: types crossing a boundary come from one zod schema (`z.infer`), never retyped in a consumer.
- Enum values are stored in DynamoDB and sent over the API: never rename one.
- `cloud.ts` holds public identifiers only. No secrets, keys or account values belong in this package.
- Sunrise and sunset only; never legal shooting hours.
