# @huntclub/e2e

End-to-end job tests ([`docs/JOBS.md`](../docs/JOBS.md)) with Playwright in Chromium: the built web admin over the seeded demo club and the built public site, each at 1280 x 800 and 375 x 667, against local servers with no AWS.

## Layout

| Path                                                     | What                                                                                       |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `web/`                                                   | Web admin jobs (`A01`–`A24`), operator jobs (`O01`–`O03`) and `X01` (no former name)       |
| `site/`                                                  | Public site jobs (`P01`–`P05`) and `X01`                                                   |
| `playwright.config.ts`                                   | One project per server and screen size                                                     |
| `servers.ts`, `serve-web.ts`, `serve-site.ts`            | Start the web admin's and the site's own local servers over `web/dist-kit` and `site/dist` |
| `fixtures.ts`, `axe.ts`, `siteForms.ts`, `formerName.ts` | Shared fixtures and checks used by the specs                                               |
| `global-setup.ts`, `make-invites.ts`, `invites.ts`       | Builds the sample invite links once before the run                                         |

Each job's click budget and test file come from `@huntclub/shared/jobs` (read from `docs/JOBS.md`), the only workspace dependency. Nothing depends on this workspace.

## Scripts

From the repo root (builds the web admin in kit mode and the site, then runs the tests):

```sh
npx -w @huntclub/e2e playwright install chromium   # once
npm run test:e2e
```

In this workspace: `test:e2e` (tests only, against existing builds), `serve:web` and `serve:site` (the servers on their own), `typecheck` and `lint`.

The servers listen on 4317 (web) and 4318 (site), as in CI. To run beside something already on those ports, set `E2E_WEB_PORT` and `E2E_SITE_PORT` (read in `servers.ts`, the one source of the ports and origins): `E2E_WEB_PORT=5417 E2E_SITE_PORT=5418 npm run test:e2e`.

## Rules

- A job test proves a job in [`docs/JOBS.md`](../docs/JOBS.md); add or change the job there first.
- No AWS: the tests run against local builds (the web admin's kit build serves the demo club, never in production).
