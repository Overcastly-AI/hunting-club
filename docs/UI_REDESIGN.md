# UI redesign: the shadcn/ui plan

The owner-ordered redesign (UI Director, 2026-12-02) moves the web admin, the public site and the
phone app onto one component system: shadcn/ui ("new-york", Tailwind v4, CSS variables) on the web
and the site, and a hand-port with the same names, variants and sizes in the Expo app. This file is
the plan: what each phase builds, the structure and accessibility requirements every phase keeps,
and how it is checked. The look and every measurement are in
[docs/design/redesign-spec.md](design/redesign-spec.md) (where this file and the spec disagree, the
spec wins); the doctrine and the field rules are in [docs/DESIGN.md](DESIGN.md); the departures from
the Director's order and the owner decisions are in [docs/design/decisions.md](design/decisions.md).

The earlier brief (2026-11-26, phases P1 to P5 on the hand-written kit) is done and replaced. Its
structural requirements below still apply, restated for the new kit.

## Owner rules that shape the system (CLAUDE.md)

- **Touch hit area 48 x 48**, added invisibly around a smaller drawn box (default Button 36 on a
  desktop, 40 on touch). Rows that touch are 48 tall on touch so hit areas never overlap.
- **Archivo**, at normal width only, 400/500/600. **Body 16**, **nothing under 13 px**.
- **Theme tokens only.** `packages/design/src/theme.ts` is the one source of every colour;
  `packages/design/src/ui.ts` maps it to shadcn's variables and is the one source for the web and
  the app. Tailwind's own palette, sizes, radii and shadows are cleared.
- **iOS and Android parity**: the app's components match `packages/ui` by name, variant and size.
- **Offline-first, CSP-safe**: no `<style>` injection (`style-src 'self'`); a primitive that injects
  one is replaced (modals are the native `<dialog>`, menus are non-modal, Select is native).
- **No legal shooting hours** (sunrise and sunset only), and **Ask for a Hand is never 911-like**.
- **DRY**: one copy of each primitive (`packages/ui`), one source of each value, generated files
  tested for being up to date. No new dependency beyond those in docs/SPEC.md without asking.

## Structure every page keeps

- **Shell** (spec 6.1, 6.2): beside the sidebar (`SIDEBAR_MEDIA`, the `docked:` variant) the shadcn
  Sidebar (inset, folds to a 48 icon rail; club switcher on top, account at the bottom, Club and
  Account groups) and the page in a rounded inset under a 48 topbar with the sidebar toggle and a
  breadcrumb (on My club too, just "My club", above its map; UI Director, 2026-12-03). On a phone either way up (`TAB_BAR_MEDIA`) the bottom tab bar (My club, Roster, Stands,
  Harvests, More) and the More sheet with the other pages, the club, Theme, Privacy, Terms and Sign
  out. Sign out lives only in the account menu and the More sheet.
- **Page header** on every page: title, one muted line, actions right-aligned (at most one primary),
  a Separator. Content at most 1152 wide, gutters 24 (16 on a phone). A map page fills the inset.
- **Skip link**; `<main id="main">`; the h1 takes focus on a route change (ring on `:focus-visible`
  only); `aria-current="page"` on the current nav item and tab; Page not found inside the shell.
- **States**: every loading state is a Skeleton with a polite status (after 200 ms); every empty
  state is an Empty (48 icon, title, one line, one action); errors say what went wrong and how to fix
  it; status is an icon and a word, never colour alone.
- **Tables** (DataTable): sortable headers with `aria-sort`, rows 44 on a desktop; on a phone each
  row becomes a stacked 48+ row (the name with the actions on its top row, a 13 muted line under
  it with a status Badge after it), never a key/value sheet.
- **Dialogs and sheets**: the native modal `<dialog>` (focus moves in, Esc closes, focus returns to
  the opener, the page behind is inert and does not scroll); bottom sheets on phones, at most 88% of
  the window.
- **Prices and trial copy** come from `CLUB_PRICING`; sign-in words from `signInCopy` (shared with the
  app).

## Phases

One reviewable PR per phase step; dev deploys after each; the UI Director reviews every deploy.

| Phase | Builds | State |
|---|---|---|
| 1a | `packages/ui` (every primitive, sized to the spec), tokens generated from theme.ts (theme.css, the app's theme, parity and contrast tests), Tailwind v4 beside the old stylesheet (`legacy` cascade layer), the kit at `/app/#/_kit/ui`, `web/scripts/ui-check.ts` | Merged (#144) |
| 1b | Admin shell: Sidebar (inset, icon rail), club switcher, account menu, topbar and breadcrumb, page header pattern, phone tab bar and More sheet; the old shell stylesheet deleted | This deploy |
| 1c | Sign-in: desktop split (form column beside the sample club's map), phone Card alone; the code step as one one-time-code field in tabular figures (6-digit sign-up and 8-digit sign-in codes); the old sign-in styles deleted | This deploy |
| 1d | These docs rewritten to the new system (DESIGN.md, this file) | This deploy |
| 2 | Admin pages on the kit: My club side panel (6.4, 6.5), Stands and areas (6.6), Roster, Harvests, Map packs, Billing; their old styles deleted | Next |
| 3 | Map chrome on the kit (pill, icon group, sheet, markers, layers; spec 6.4 to 6.9) on the web; the public site (6.7) | Later |
| 4 | The Expo app's hand-port (`app/src/components/ui`) and its screens (6.8), static Archivo cuts | Later |

1b, 1c and 1d ship together as one visible deploy (UI Director). Pages not yet moved (Phase 2 and
3) render inside the new shell with their old styles until their phase.

## Checks on every phase

- `npm run typecheck`, `npm run lint` (with prettier) and `npm test` in every workspace.
- `web/scripts/shoot.ts` against the kit build, served with the real security headers: no
  Content-Security-Policy violation, no sideways scroll, axe with no serious or critical issue, map
  chrome within its coverage budget, and the shell and sign-in at 1280, 768, 375 and 851 x 393 in
  both themes, measuring that a default desktop Button is 36 tall (40 on touch) and that every shell
  control takes a tap anywhere in the 48 x 48 square around its centre. The site has its own shoot
  (`site/scripts/shoot.mjs`); `web/scripts/ui-check.ts` checks the kit's primitives.
- Before and after screenshots in `docs/redesign/shadcn-<phase>/`, beside the spec's mockups.

## Global rules

- Do not loosen the CSP. No tracking. No placeholder data in production screens (sample data is for
  the dev-only demo and kit).
- Never ship half a redesign in one deploy: a deploy is coherent (old pages inside the new shell are
  allowed between phases; old nav beside new is not).
- Nothing in these documents or PRs includes passwords, tokens or keys.
