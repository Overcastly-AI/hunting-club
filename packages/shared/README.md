# @huntclub/shared

Domain types, constants, zod schemas and pure logic shared by the app, the web admin, the public site, infra and the Lambdas: the place a definition goes when more than one workspace needs it ([`docs/QUALITY_BAR.md`](../../docs/QUALITY_BAR.md) section 1). Protocol code goes in `packages/mesh` and hunting rules in `packages/core` instead.

## Entry points

- `.` (`src/index.ts`): everything below that is safe in any bundle, for example the domain enums (`enums.ts`), club entities and their schemas (`club.ts`), the club API's wire format (`api.ts`, `apiPaths.ts`) and its typed client (`apiClient.ts`), sunrise and sunset (`sun.ts`), map layers and units.
- Subpaths for narrow imports, so a small bundle (a site page script, the Expo config) does not pull in the rest: `./app` (`APP_NAME`, app IDs, domains), `./cloud` (each environment's public identifiers), `./limits`, `./pricing`, `./maps`, `./tileHost`, `./siteForms`, `./siteAnalytics`, `./shareLinks`, `./qr`, `./schema-runtime` and more (see `exports` in `package.json`).
- React hooks shared by the app and the web: `./useCooldown`, `./useCodeEntry`, `./useLatest`, `./useTileHost`, `./usePlaceSearch`.
- Tests only: `./testing` and `./memoryClub` (the one in-memory club service behind the app's and the web's tests and the web admin's dev-only demo; never in a production build). `./jobs` reads [`docs/JOBS.md`](../../docs/JOBS.md) in Node for the job tests.

Used by every other workspace: `app`, `web`, `site`, `infra`, `e2e`, `packages/api`, `club-data`, `core` and `mesh`. It depends on `@huntclub/design` and `@huntclub/pmtiles` only.

## Folders

`src/` is split by concern. Moving a module between folders never changes a public subpath: each key in `package.json` `exports` keeps its name and only its target moves. Tests sit in each folder's own `__tests__/`; shared fixtures and fakes stay in `src/testing/`, `src/testing.ts` and `src/memoryClub/`.

| Folder       | What lives there                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/map/`   | The map's look and model: MapLibre styles (`mapStyle*.ts`), the layer catalog, choices and picker (`mapLayer*.ts`, `basemapLayers.ts`, `layerChoices.ts`, `layerPicker.ts`), contours, public land, club layers, the credit line, scale bar, opening camera and reset, drawn shapes and their geometry (`draw.ts`, `propertyLine.ts`, `shapeGeometry.ts`, `edgeDashes.ts`, `mapShapes.ts`), and place search (`placeSearch*.ts`, `placeSources.ts`, `placeBoundaries.ts`, `geocode.ts`). |
| `src/tiles/` | Tile services and the tile host (`maps.ts`, `tile*.ts`) and club map pack downloads (`mapPacks.ts`).                                                                                                                                                                                                                                                                                                                                                                                     |
| `src/api/`   | The club API's wire format and paths (`api.ts`, `apiPaths.ts`), its typed client (`apiClient.ts`, `clubApi*.ts`), the injected `fetch` (`http.ts`), and email-code sign-in and the signed-in session (`cognito.ts`, `session.ts`).                                                                                                                                                                                                                                                       |
| `src/club/`  | Club domain logic: entities and schemas (`club*.ts`; `clubLayers.ts`, their MapLibre layers, is in `map/`), members and member actions, invites, settings, the club switcher, leaving, properties, zones, stands (`standDraft.ts`, `standMove.ts`, `zoneDraft.ts`, `zoneSnap.ts`) and location privacy.                                                                                                                                                                                  |
| `src/copy/`  | Words shared across surfaces: the legal documents (`legal*.ts`), `*Words.ts` and `*Copy.ts`.                                                                                                                                                                                                                                                                                                                                                                                             |
| `src/site/`  | The public site's forms and visit counts (`siteForms.ts`, `siteAnalytics*.ts`).                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/react/` | Every React hook (`use*.ts`), each its own subpath (`./useCooldown`, `./useCodeEntry`, `./useLatest`, `./useTileHost`, `./usePlaceSearch`).                                                                                                                                                                                                                                                                                                                                              |

Left at the `src/` root, because each is its own small concern that no folder above owns (or is used across all of them): app identity and cloud identifiers (`app.ts`, `cloud.ts`), domain enums and field rules (`enums.ts`, `enumSchemas.ts`, `fields.ts`, `limits.ts`, `dateBounds.ts`, `names.ts`, `graphemes.ts`, `units.ts`, `usStates.ts`, `meshIds.ts`, `loraRegions.ts`), entitlements and their signing (`entitlement*.ts`, `ed25519.ts`, `base64url.ts`, `hash.ts`), accounts, billing, the operator and product records (`pricing.ts`, `checkout*.ts`, `operator.ts`, `metrics.ts`, `productEvents.ts`, `shareLinks.ts`, `accountDeletion.ts`, `typedConfirm.ts`), field conditions (`sun.ts`, `clock.ts`, `compass.ts`, `readout.ts`, `freshness.ts`, `needsYou.ts`, `harvestReport.ts`), small utilities (`time.ts`, `json.ts`, `promised.ts`, `turns.ts`, `structurallyEqual.ts`, `redaction.ts`, `secureKeys.ts`, `schemaRuntime.ts`, `qr.ts`), the sample property (`sample.ts`), the job table reader (`jobs.ts`), and the entry points `index.ts` and `testing.ts`.

Boundary: `packages/api`, `packages/club-data` and `infra/lambda` run in Node with no React and never import from `src/react/` (an `eslint.config.js` `no-restricted-imports` rule, built from the `exports` that point into `src/react/`).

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
