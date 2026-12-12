# @huntclub/ui

The web UI kit for the club admin (`web/`) and the public site (`site/`): shadcn/ui (new-york style, Tailwind v4, CSS variables) with one copy of every primitive, sized to [`docs/design/redesign-spec.md`](../../docs/design/redesign-spec.md). Its theme is generated from `@huntclub/design`, so the web uses the same tokens as the app.

## Entry points

There is no `.` export; import by path (see `exports` in `package.json`):

| Export           | What                                                                                                                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `./components/*` | The primitives (`button`, `dialog`, `data-table`, `sidebar`, `segmented`, `toast`, ...)                                     |
| `./lib/*`        | Shared helpers: `utils` (`cn`), `styles` (class fragments such as the focus ring), `focus`, `modal`, `hover`, `portalTheme` |
| `./hooks/*`      | `use-media-query`                                                                                                           |
| `./styles.css`   | The Tailwind entry the web and site import                                                                                  |
| `./theme.css`    | The generated theme variables                                                                                               |
| `./kit/*`        | `gallery`: every primitive in its variants, used by the kit tests and the web's kit page                                    |
| `./testing/*`    | Test helpers (axe, jsdom setup, pointer and media fakes, the tokens-only check). Tests only                                 |

Used by `@huntclub/web` and `@huntclub/site`; depends on `@huntclub/design`.

## Scripts

```sh
npm test -w @huntclub/ui        # Vitest (jsdom): behaviour and axe for every primitive
npm run theme -w @huntclub/ui   # regenerate src/theme.css and src/styles.css from @huntclub/design
npm run typecheck -w @huntclub/ui
npm run lint -w @huntclub/ui
```

## Rules

- `src/theme.css` and `src/styles.css` are generated: never edit them by hand. A test fails while they are out of date.
- Theme tokens only: no colour literal, no Tailwind palette colour and no text under 13 px (`testing/tokensOnly.ts` checks the kit's and the site's sources).
- Archivo font and 48 px tap targets, per [`CLAUDE.md`](../../CLAUDE.md).
