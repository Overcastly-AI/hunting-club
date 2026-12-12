# @huntclub/design

The design tokens: the one source of every colour, type size, size, radius and spacing value in the app, the club admin and the public site ([`docs/DESIGN.md`](../../docs/DESIGN.md), [`docs/design/redesign-spec.md`](../../docs/design/redesign-spec.md)). Also the web CSS generated from them, the logo, map chrome and basemap palettes, and the Archivo web font. Plain TypeScript: no React Native or DOM code.

## Entry points

- `.` (`src/index.ts`): themes (`theme.ts`: field, daylight and night), colours, sizes, type scale, contrast helpers, map chrome, components and the CSS builder (`css.ts`).
- Subpaths for small or Node-only imports: `./colors`, `./logo`, `./contrast`, `./publicLand`, `./mapChrome`, `./basemaps`, `./aerial`, `./dawnScene`, `./dawnControl`, `./png`, `./pngSize`.
- `./fonts/*`: `Archivo-Latin.woff2`, the subset web font (see [`fonts/README.md`](fonts/README.md)).
- `./testing`: test helpers for what is drawn over the map. Tests only.

Used by `@huntclub/app`, `@huntclub/web`, `@huntclub/site`, `@huntclub/ui`, `@huntclub/shared` and `@huntclub/infra`.

## Scripts

```sh
npm test -w @huntclub/design           # Jest
npm run typecheck -w @huntclub/design  # src and scripts
npm run lint -w @huntclub/design
npm run icons -w @huntclub/design      # rewrite the app icons, splash and site favicons from the logo
npm run docs -w @huntclub/design       # rewrite docs/design/contrast-table.md and the mockups' tokens.css
npm run dawn:preview -w @huntclub/design  # write a review page for the dawn scene to design/background/out/
```

## Rules

- Every colour value comes from `src/theme.ts`; everywhere else uses theme tokens, never a hard-coded colour. Generated files (`packages/ui`'s `theme.css`, the design docs) have tests that fail while they are out of date.
- Text sizes and tap targets follow [`CLAUDE.md`](../../CLAUDE.md); the size tokens here encode them.
