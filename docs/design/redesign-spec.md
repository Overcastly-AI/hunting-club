# Hunt Club Mesh redesign: build spec

Status: design, 2026-12-03. Replaces the visual doctrine in docs/DESIGN.md and docs/UI_REDESIGN.md
once the owner signs off (Phase 1 rewrites those two files from this one). Base: shadcn/ui
("new-york", Tailwind v4, CSS variables) on the web and site, and a StyleSheet hand-port with the
same names, variants and sizes in the Expo app.

Mockups: `docs/design/mockups/*.html` (open in a browser, no build). Screenshots:
`docs/design/mockups/shots/`. Departures from the UI Director's order and the owner decisions:
`docs/design/decisions.md`.

Where this spec and the mockups disagree, this spec wins. Every number here is a px value at
1x unless it says otherwise.

## 0. The idea in one paragraph

A field instrument, not a web form. The map is the product, so the chrome is a few small,
dark-glass objects floating on real imagery: one pill, one joined icon group, one sheet. Type is
Archivo at normal width, set small and tight, with tabular numbers everywhere something is
measured, like a GPS readout. Surfaces are a quiet loden-tinted charcoal ladder (dark "field") or
clean white on a faint grey-green page (light "daylight"). Hairlines separate; boxes are rare.
Blaze orange is the one bright thing on any screen: the main action, you on the map, or the
selected stand. Everything else is neutral.

## 1. Tokens

### 1.1 Source of truth and generation

- `packages/design/src/theme.ts` stays the one source of hex values. Phase 1 replaces its values
  with the table below (done in Phase 1a; `docs/design/tokens.py` is gone, and the mockups'
  `tokens.css` and `docs/design/contrast-table.md` are generated from theme.ts by
  `npm run docs -w @huntclub/design`).
- Generate from theme.ts: `packages/ui/src/theme.css` (`:root` = dark, `.light` = daylight, plus a
  Tailwind v4 `@theme inline` block mapping `--color-background: var(--background)` and so on) and
  the app's theme object. The parity test compares the two.
- Dark is the default. `<html class="light">` (web) or the theme preference (app) selects
  daylight. "System" follows `prefers-color-scheme`.
- All values are opaque `#RRGGBB` so the contrast tests can read them. The director's
  `rgba(255,255,255,0.09)` border is replaced by its opaque equivalent on a card (`#252B28`).
  Only the HUD uses alpha, and it is generated from `plate` (section 1.4).

### 1.2 Colour tokens

| theme.ts | shadcn variable | Field (dark) | Daylight (light) | Job |
|---|---|---|---|---|
| `canvas` | `--background`, `--sidebar` | `#0A0C0B` | `#F6F7F5` | Page; sidebar; tab bar; input fill |
| `text` | `--foreground` (and every `*-foreground` of a neutral surface) | `#ECEEEC` | `#0E1412` | Words, readouts, icons |
| `plate` | `--card`, `--popover` | `#121614` | `#FFFFFF` | Cards, popovers, sheets, admin inset, HUD (at 92%) |
| `raised` | `--muted`, `--secondary` | `#1A1F1C` | `#EFF1EE` | Secondary button, Tabs track, selected table row |
| `pressed` | `--accent` | `#232925` | `#E6E9E5` | Hover and pressed fill; selected nav item |
| `textSecondary` | `--muted-foreground` | `#9CA6A0` | `#424D48` | Second lines, captions, table heads, inactive nav |
| `textTertiary` | `--placeholder` | `#8F9993` | `#56615B` | Placeholders only |
| `borderSubtle` | `--border` | `#252B28` | `#E0E4DF` | Hairlines: cards, tables, dividers (decorative) |
| `borderControl` | `--input` | `#6F7A74` | `#7A847F` | 1 px edge of Input, Select, Checkbox, Radio, Switch track; sheet grabber |
| `accent` | `--primary` | `#FF7A1F` | `#FF7A1F` | The one main action; you; the selected stand |
| `accentHover` | `--primary-hover` | `#FF8F40` | `#FF8F40` | Primary while hovered or pressed |
| `onAccent` | `--primary-foreground` | `#160E06` | `#160E06` | Text and icons on primary (white is banned, 2.6:1) |
| `accentBorder` | `--primary-edge` | `#FF7A1F` | `#C4540C` | 1 px edge of a primary fill (daylight: deeper orange, not ink) |
| `accentText` | `--primary-text` | `#FF8F40` | `#A8420A` | Orange as text: only the "You" map label |
| `focusRing` | `--ring` | `#FF8F40` | `#B84D0A` | 2 px ring, 2 px offset, `:focus-visible` only |
| `danger` | `--destructive` | `#F2655A` | `#B3261E` | Destructive text and actions |
| `dangerTint` | `--destructive-tint` | `#331A18` | `#FAE3E0` | Destructive Alert and Badge fill |
| `onDanger` | `--destructive-foreground` | `#1A0503` | `#FFFFFF` | Text on a filled destructive button (confirm step only) |
| `success` | `--success` | `#4ADE80` | `#0F6B3A` | Success text and icons |
| `successTint` | `--success-tint` | `#13251A` | `#E1F1E6` | Success Badge and Alert fill |
| `onSuccess` | `--success-foreground` | `#0A0C0B` | `#FFFFFF` | Text on a success fill |
| `warning` | `--warning` | `#F5C04E` | `#6B4C00` | Ask for a Hand icon and text; warning text |
| `warningTint` | `--warning-tint` | `#2A2310` | `#FBEBC0` | Ask for a Hand banner wash; warning Badge |
| `info` | `--info` | `#8EC5FF` | `#1B5EA6` | Info text |
| `infoTint` | `--info-tint` | `#15212C` | `#E1EBF6` | Info Badge and Alert fill |
| `fresh` | `--fresh` | `#4ADE80` | `#157F3C` | Heard just now: solid ring, mesh dot, "Open" |
| `stale` | `--stale` | `#F5C04E` | `#8A6200` | Not heard lately: broken ring |
| `alert` | `--alert` | `#FF5A4E` | `#C2281C` | Unread badge, north arrow |
| `onAlert` | `--alert-foreground` | `#1A0503` | `#FFFFFF` | Text on alert |
| `wind` | `--wind` | `#8EC5FF` | `#1B5EA6` | Wind arrow |
| `mapLine` (new) | `--map-line` | `#F4F2EA` | `#F4F2EA` | Property line and area edges, both themes |
| `mapCasing` (new) | `--map-casing` | `#0A0C0B` | `#0A0C0B` | Casing under the property line, both themes |

Map label halo = `plate`. Unchanged rule: status is never colour alone (icon plus word).

### 1.3 Contrast, computed

Every rule in `THEME_CONTRAST_RULES` (text 4.5:1 and UI 3:1 on canvas, plate, raised and pressed,
plus the listed pairs) and the daylight 7:1 body rule, recomputed for these values:
**Field: 75 of 75 pairs pass. Daylight: 83 of 83 pass** (the daylight count adds the 7:1 body rule; both add the two HUD-over-imagery checks and the tooltip's words on its fill). Full list:
`docs/design/contrast-table.md` (generated). The tightest pairs and the ones people ask about:

| Pair | Field | Daylight | Floor |
|---|---|---|---|
| foreground on background / card | 16.82 / 15.65 | 17.33 / 18.63 | 4.5 (7 daylight) |
| muted-foreground on background / card | 7.83 / 7.28 | 8.19 / 8.80 | 4.5 (7 daylight) |
| muted-foreground on accent (hover row), the worst surface | 5.92 | **7.19** | 4.5 (7 daylight) |
| placeholder on accent | 5.05 | 5.27 | 4.5 |
| input edge on card / on accent | 4.10 / **3.33** | 3.86 / **3.16** | 3 |
| primary-edge on card | 7.00 | 4.54 | 3 |
| ring on card / on accent | 8.04 / 6.54 | 5.12 / 4.18 | 3 |
| primary-foreground on primary | 7.33 | 7.33 | 4.5 |
| destructive on card | 5.90 | 6.54 | 4.5 |
| warning on warning-tint (Ask for a Hand) | 9.31 | 6.67 | 4.5 |
| fresh / stale ring on card | 10.47 / 10.89 | 5.08 / 5.49 | 3 |
| foreground on HUD (card 92% over white ground / black ground) | 12.64 | 15.62 | 4.5 |
| muted-foreground on HUD, worst ground | 5.88 | 7.38 | 4.5 |

### 1.4 Radii, borders, elevation

| Token | px | Used by |
|---|---|---|
| `--radius` | 8 | base (shadcn `rounded-lg`) |
| `sm` | 4 | Checkbox |
| `md` | 6 | Button, Input, Select, Badge, Tabs trigger, stand marker, table type tile, nav item |
| `lg` | 8 | Card, Popover, DropdownMenu, Table frame, HUD icon group, Tabs track, basemap thumb (6) |
| `xl` | 12 | Sheet top corners, Dialog, the admin inset, phone frame-free surfaces |
| `full` | 999 | Map pill, Avatar, Switch, hunter marker, you dot, count Badge |

Borders. 1 px everywhere. `--border` for cards, tables, dividers, popovers, the tab bar top and
the sidebar-to-inset edge. `--input` (3:1) for Input, Select, Checkbox, Radio, Switch track.
2 px only for: the selected basemap ring, the selected stand ring, the hunter freshness ring, the
focus ring, the tab bar's 24 x 2 active indicator. No 1.5 px anywhere.

Elevation:

| Level | Value (dark / light) | Used by |
|---|---|---|
| none | border only | Card on a page, Table, sidebar |
| `shadow-xs` | `0 1px 2px rgba(0,0,0,.40)` / `.05` | Button outline, Input, Tabs active trigger |
| `shadow-md` | `0 4px 12px rgba(0,0,0,.45), 0 0 0 1px rgba(0,0,0,.5)` / `0 4px 12px rgba(0,0,0,.10), 0 0 0 1px rgba(0,0,0,.04)` | Popover, DropdownMenu, Select content, Tooltip |
| `shadow-lg` | `0 8px 24px rgba(0,0,0,.35)` / `.16` | Dialog, Sheet, every HUD object |
| scrim | `rgba(0,0,0,.6)` / `.4` | behind Dialog and modal Sheet |
| HUD | fill `plate` at 92% (`#121614EB` / `#FFFFFFEB`), 1 px `rgba(255,255,255,.10)` / `rgba(0,0,0,.10)`, `shadow-lg`, web adds `backdrop-filter: blur(12px)` | pill, icon group, layers popover, sample chip |

The app draws the HUD at 92% without blur (no new native dependency). Shadows are allowed only on
things that float (HUD, popovers, dialogs, sheets, map markers). Cards on a page never get one.

## 2. Type

Archivo variable, **normal width only** (`font-stretch: 100%`; never set `wdth`). Weights 400,
500, 600 only. The app loads static 400/500/600 cuts (generate them from the variable file with
fonttools `instancer` at wdth 100; no new runtime dependency). Headings 600 with negative
tracking. `font-variant-numeric: tabular-nums` on every time, distance, bearing, count, acreage,
coordinate and price. Sentence case everywhere; no all-caps labels. Floor: **no text under 13 px
anywhere**, on or off the map.

| Style | Desktop (>= 1024, mouse) | Phone and app (< 1024 or touch) | Weight, tracking |
|---|---|---|---|
| display (site hero h1) | 56/60 | 36/40 | 600, -0.03em |
| h2 (site section) | 32/38 | 26/32 | 600, -0.02em |
| page title | 24/32 | 20/28 | 600, -0.02em |
| sheet / dialog title | 17/24 | 17/24 | 600, -0.01em |
| title (card, section, plan) | 16/24 | 16/24 | 600, -0.01em |
| stat (readout cell) | 20/28 | 20/28 | 600, -0.01em, tabular |
| body | **16/24** (14/20 if the owner approves, D2) | 16/24 | 400 |
| site lede | 18/28 | 16/24 | 400, muted |
| label, button, nav item | 14/20 | 16/20 | 500 |
| input text | 16 (14 with D2) | 16 (iOS zoom floor) | 400 |
| table header | 13/18 | 13/18 | 500, muted |
| section header (in panels and sheets) | 13/18 | 13/18 | 500, muted |
| small, caption, second line | 13/18 | 13/18 | 400, muted |
| badge | 13/16 | 13/16 | 500 |
| tab bar label | n/a | 13/16 | 500 |
| map label, first line | 13/16 | 13/16 | 600, 3 px stroke halo in `plate` (`paint-order: stroke fill`) |
| map label, second line | 13/16 | 13/16 | 400, foreground (UI review 2026-12-03: muted did not read on imagery), same solid halo |
| area label | 13/16 | 13/16 | 500, +0.06em, halo |
| hunter initials | 13 | 13 | 600 |
| map pill | 13/18 | 14/18 | 500, tabular |

## 3. Controls: drawn size and hit area

The rule: the **drawn box** follows density; the **hit area is 48 x 48 on any touch input**
(owner rule), added invisibly and centred, never by inflating the box. Web: `.hit::after {
content:""; position:absolute; left:50%; top:50%; width:max(100%,48px); height:max(100%,48px);
transform:translate(-50%,-50%) }` inside `@media (pointer: coarse)`. App: `hitSlop` =
`(48 - size) / 2` on each short side. Neighbouring hit areas may touch but not overlap: two 40 px
controls sit 8 px apart, or are joined into one group whose cells are 48 tall.

| Control | Desktop drawn | Touch drawn | Touch hit | Padding x | Text | Icon |
|---|---|---|---|---|---|---|
| Button `sm` | 32 | 36 | 48 | 12 | 14 / 16 | 16 / 20 |
| Button `default` | **36** | **40** | 48 | 16 | 14 / 16 | 16 / 20 |
| Button `lg` | 40 | 44 | 48 | 24 | 14 / 16 | 16 / 20 |
| Button `icon` / `icon-sm` | 36 / 32 square | 40 / 36 square | 48 | 0 | | 16 / 20 |
| Check In / Check Out (app, one per screen) | n/a | **48** tall, min 128 wide | 48 | 20 | 16/600 | 20 |
| Ask for a Hand (beside Check In) | n/a | min 48 x 48 outline, the hand over its word | 48 | 4 | 13 "Ask", `--warning` | 22, `--warning` |
| Input, Select trigger | 36 | 44 | 48 | 12 | 16 | 16 |
| InputOTP slot (sign-in code) | 40 x 44 | 40 x 48 | 48 | | 20/600 tabular | |
| Switch | 32 x 18, knob 12 | 40 x 24, knob 18, in a 48 row | row | | | |
| Checkbox / Radio | 16 | 20, in a 48 row | row | | | |
| Tabs (track / trigger) | 36 / 30 | 40 / 34 | 48 | 12 | 14 | 16 |
| Badge | 22 | 22 | n/a | 8 | 13 | 14 |
| Count badge | 20, min 20 wide | 20 | n/a | 6 | 13 tabular | |
| Table header / row | 36 / **44** (40 with D2) | stacked rows 48 | row | 12 (first 16) | | |
| List row in a panel | 40 (with chevron) | 48 | row | 0 | body | 16 |
| Sidebar item | 36 | n/a | | 8 | 14/500 | 16 |
| Tab bar item | n/a | 56 tall | 56 | | 13/500 | 20 |
| Map pill | 36 | 40 | 48 | 12 / 14 | 13 / 14 | 14 |
| Map icon group cell | 36 x 36 | **40 wide x 48 tall** | 48 | | | 16 / 20 |
| Stand marker | 28 square | 28 square | 48 | | | 16 |
| Hunter marker | 32 round + 2 ring | 32 round + 2 ring | 48 | | 13/600 | |
| You | 16 dot, 2.5 border `plate`, 6 px halo `primary` at 22% | same | n/a | | | |
| Sheet grabber | 36 x 4, `--input` | same | full 48 top zone | | | |

Desktop sizes apply to the web at >= 1024 with a fine pointer. Any coarse pointer (tablets, touch
laptops) gets the touch column at every width.

## 4. Spacing, layout, icons

- Spacing: Tailwind's 4 px scale. Card padding 16 (`p-4`); sheet side padding 16; page gutters
  24 desktop, 16 phone; gap between cards 16; section gap in a panel 0 with a hairline between
  sections and 16 inside; stack gap 8 to 12. Admin content max width 1152 (`max-w-6xl`).
- Map chrome inset from the map edge: 12 everywhere.
- Icons: lucide, stroke 1.75. 16 in desktop controls, rows, sidebar and badges (14); 20 in touch
  controls and the tab bar; 22 for Ask for a Hand only; 48 only in an Empty state. Never a 24 icon
  in a box under 48. Stand types keep `STAND_TYPE_ICON_NAMES` (TreePine, LadderStand from `LADDER_STAND_GLYPH`, Tent).
  Map packs use `Package` in nav and `PackagePlus` for "Build map pack". Fit property uses
  `LocateFixed` on desktop; Find me uses `LocateFixed` in the app.

## 5. Component inventory

All names, variants and sizes are shadcn's and identical on web and app (`packages/ui` for web
and site; `app/src/ui` for the hand-port).

| Component | Variants | Sizes | Notes |
|---|---|---|---|
| Button | default, solid, secondary, outline, ghost, destructive, link | sm, default, lg, icon, icon-sm | default = orange, max one per view. solid = `--foreground` fill, `--background` text: a main action where the view's orange is taken. outline = card fill, `--border`, shadow-xs. link = foreground, underline in muted, never orange |
| ButtonGroup | vertical (map), horizontal | follows Button | Joined icon group: shared HUD surface, 1 px `--border` dividers, radius lg |
| Badge | secondary, outline, success, warning, info, destructive (and default, unused in product) | 22; count 20 | Tone badges carry an icon and a word |
| Card | Header, Title, Description, Content, Footer, Action | p-4 | No shadow on a page |
| Table / DataTable | | row 44 / header 36 | Selected row = `--muted` fill, no orange. Row actions = ghost icon-sm with DropdownMenu |
| Tabs | default | 36 track | Roster filter, Harvests range, pricing period |
| Input, Textarea, Select, InputOTP, Label, Field | | 36 / 44 touch | Input fill `--background` inside cards |
| Switch, Checkbox, RadioGroup | | as section 3 | Switch on = `--foreground` track, `--card` knob (not orange) |
| Sidebar | variant `inset`, collapsible `icon` | 240 / 48 | Section 6.1 |
| Sheet | side right (desktop editors), bottom (phone, our MapSheet logic) | | Top radius 12 |
| Dialog, AlertDialog | | max-w 440 (480 invite) | Radix, CSP-tested |
| Popover, DropdownMenu, Tooltip | | shadow-md | Tooltip on every icon button; 13 px, 6 px radius, `--tooltip` fill with `--tooltip-foreground` text and the HUD's edge: daylight's ink inverted, the dark and red themes' raised fill (never a light slab over a night map; UI Director, 2026-12-11) |
| Alert | default, warning, destructive, info, success | p-3, radius lg | Replaces Banner |
| Avatar | round, square (club) | 28, 32 | Initials 13/600 |
| Separator, Skeleton, Breadcrumb, Empty | | | Empty: 48 icon in muted, title 16/600, one line, one button |
| Toast | Radix Toast (keep) | | Bottom-right desktop, above tab bar on phone |
| TabBar (ours) | | 56 + safe area | Section 6.2 |
| MapPill, MapIconGroup, StandMarker, HunterMarker, YouMarker, MapLabel (ours) | | section 3 | One spec in `mapChrome.ts` |

## 6. Screens

### 6.1 Admin shell (web, >= 1024)

Mockups: `admin-my-club-1280.html`, `stands-1280.html`.

- Page: `--background`. Sidebar 240 wide, full height, padding 8, no border (the inset's edge is
  the divide). Collapsed: 48 icon rail, toggled by the topbar's `PanelLeft` ghost icon-sm or
  Cmd/Ctrl+B, remembered per browser.
- Sidebar header: club switcher, 48 tall, radius md, hover `--accent`. Square 32 avatar with the
  club's initials on `--accent`, name 14/600 (truncate), sub line 13 muted tabular ("Club plan ·
  640 acres"), `ChevronsUpDown` 16. Opens a DropdownMenu (clubs, "Create a club", theme).
- Groups: label 32 tall, 13/500 muted, sentence case ("Club", "Account"). Items 36 tall, 2 px
  apart, padding 8, icon 16, 14/500, inactive `--muted-foreground`, hover `--accent` +
  foreground, active `--accent` fill + foreground. **No orange edge.** Items: My club, Roster,
  Stands and areas, Harvests, Map packs; then Billing (with a status Badge, e.g. warning "Trial ·
  2 days" tabular), Club settings.
- Footer: account row 48, round 32 avatar, name 14/600, role 13 muted, `ChevronsUpDown`; opens
  account menu (theme System/Dark/Light, sign out).
- Inset: margin 8 top, right, bottom; radius 12; `--card`; 1 px `--border`; overflow hidden.
- Topbar (every page except My club): 48 tall, 1 px bottom `--border`, padding 0 12: sidebar
  toggle, a 16 tall vertical separator, Breadcrumb 14 ("Oak Ridge Hunt Club / **Stands and
  areas**").
- Page header: padding 24, title 24/32, one muted body line (max 60ch), actions right-aligned and
  bottom-aligned, at most one `default` button. 16 below it to content.
- Tablet 640 to 1023: sidebar collapsed to the 48 rail by default; touch sizes.
- Phone < 640: no sidebar. Bottom tab bar (section 6.2, web flavour) with My club, Roster, Stands,
  Harvests, More (More opens a bottom Sheet: Map packs, Billing, Club settings, club switcher,
  theme, sign out).

### 6.2 Phone tab bar (app and web phone)

56 tall plus the safe-area inset (34 on iPhone 15, Android gesture inset), `--background`, 1 px
top `--border`. Items share the width equally; icon 20 above label 13/500, 2 gap, centred.
Inactive `--muted-foreground`; active `--foreground` with a 24 x 2 `--foreground` indicator on
the top edge, radius 0 0 2 2. Unread count: 16 tall `--alert` badge, 13 px tabular, at the
icon's top right. App: Map, Chat, Club. Web phone: section 6.1.

### 6.3 Sign-in (web)

Mockups: `sign-in.html` at 1280 and 390, `shots/sign-in-*.png`.

- Desktop (>= 1024): split. Form column 560 wide on `--background`; map pane fills the rest with
  8 margin, radius 12, 1 px `--border`. Brand top-left at (32, 28): logo 24 + "Hunt Club Mesh"
  15/600. Legal links bottom-left (32 from left, 24 from bottom), 13 muted.
- Form block 360 wide, centred in its column. Title 24/32 "Sign in to your club"; 6 below, one
  muted line "For club admins and members. We email you an 8-digit code, no password." 24 gap,
  Field (label 14/500, 8 gap, Input 36, placeholder "you@example.com"), 24 gap, Button `lg`
  block "Send code" (the one orange thing), 24 gap, Separator, 24 gap, 14 muted "Hunting with
  friends? The app is free and needs no account." + link "Get the free app".
- Code step: same block. Title "Check your email", muted "We sent a code to dale@... ." InputOTP
  8 slots in two groups of 4 with a 12 gap (slots 40 x 44, 6 apart, 20/600 tabular), Button
  `lg` block "Sign in", ghost sm "Use a different email", muted 13 "Send a new code in 0:42"
  (tabular).
- Map pane: the sample club (property line, areas, stand markers, no labels, no people) at 45%
  opacity over `--background`, framed to fit the property. Bottom-left chip "Sample club map":
  HUD, 28 tall, radius full, 13/500, `Map` icon 14.
- Phone (< 1024): no map. Brand centred 20 from top. Card 16 from the sides, 40 below the brand,
  padding 24. Title 20/28. Input 44, 16 px text. Button 44 (`lg` touch). Legal centred 24 below.

### 6.4 My club map, desktop (>= 1024)

Mockup: `admin-my-club-1280.html` (`shots/admin-my-club-1280-dark.png`, `-light.png`).

- The inset holds two columns under the 48 topbar (sidebar toggle and "My club"; UI Director,
  2026-12-03): the map (flex 1) and the side panel (360, 1 px left `--border`, scrolls on its own).
- HUD, all 12 from the map's edges:
  - Pill, top-left (only while editing on a desktop: at rest the side panel's Today has the
    times, so the map has no pill beside it; UI Director, 2026-12-03): 36 tall, radius full, HUD surface, padding 0 12, gap 8, 13/500 tabular:
    `fresh` 8 dot, "3 out", 1 x 16 divider, `Sunset` 14 "4:35 PM", `ChevronDown` 14. It is the
    conditions trigger: a Popover (320 wide, radius lg, shadow-md, 12 below the pill) with
    sunrise, sunset, the last known wind (`--wind` arrow), the club's overdue time. Never legal
    shooting hours.
  - Icon group, top-right: ButtonGroup vertical, 36 wide, cells 36 x 36, 1 px dividers: Layers,
    Zoom in, Zoom out, Fit property. 147 tall. Each has a Tooltip on the left.
  - Footer, bottom-left (10 from bottom): scale bar 56 x 6 (1.5 stroke `--foreground` on halo),
    "500 ft" tabular, "USGS The National Map", 13/500 with the map halo, no box.
- Layers: Popover from the Layers cell, opening left (aligned to its top), 300 wide, padding 12:
  three basemap thumbs 72 x 48 (radius 6, 1 px `--border`, label 13/500 below, 6 gap, 12 apart;
  selected: 2 px `--primary` ring at 2 px offset and foreground label), a 13 muted credit line,
  Separator, switch rows 40 tall (desktop): Stands, Club areas, Hunters checked in, Wind.
- Side panel sections, 16 padding, hairline between:
  1. Today: "Today" 16/600 with the date 13 muted right; 12 below a 3-cell stat row inside a
     1 px `--border` radius lg frame, cells divided by hairlines, padding 10 12: label 13 muted
     with a 14 icon (Sunrise, Sunset, AlarmClock "Overdue"), value 20/28 600 tabular.
  2. Needs you: header 32 tall (13/500 muted + count Badge). Rows padding 10 0, hairline between:
     28 square radius md icon tile (tone tint + tone icon, or `--secondary` + muted), title
     body/500, second line 13 muted, one Button outline `sm` at the right. Never orange.
  3. Out now: header + count. Rows 48: 28 avatar with a 2 px freshness ring (fresh solid, stale
     in `--stale`), name body/500, place 13 muted, time 13 tabular right (muted; `--warning`
     when stale).
  4. Stands and areas: header + ghost `sm` "Add" (Plus). Rows 40: type icon 16 muted, name
     body, optional Badge (outline "Closed"), `ChevronRight` 16.
- Selecting a stand (map or list) opens it in a right Sheet over the panel (360, same column).
- Coverage: **3.1% measured** (pill, icon group and footer over the 670 x 782 map; budget 15%).

### 6.5 My club map, phone web (< 640)

Mockup: `my-club-phone-390.html` (`shots/my-club-390-dark.png`, `-light.png`).

- Map from the top edge to the tab bar (390 x 788). No app bar.
- Pill top-left 40 tall, 14/500: dot, "3 out", divider, sunset time, chevron (opens the
  conditions card as a Popover below it, full width minus 24).
- Icon group top-right: 40 wide, two cells 40 x 48 (Layers, Find me), 97 tall. Zoom by pinch and
  double-tap (existing gestures).
- Footer 8 above the sheet's top, moves with it.
- Sheet (bottom, `MapSheet` logic kept): radius 12 top, 1 px HUD top edge, shadow `0 -8px 24px
  rgba(0,0,0,.28)`, `--card`.
  - Peek 56: grabber at 6 from top, then a 46 row, padding 0 16: club name 16/600 (truncate) and
    a warning Badge "3 need you" (CircleAlert). The whole peek is the 48+ drag and tap zone.
  - Half (0.5 of the map): Today stat row, then Needs you, Out now, Stands and areas as in 6.4,
    rows 48.
  - Full (0.88): same content scrolling; map chrome hides.
  - Short window (landscape): side sheet 360 at the bottom left, as today (`sheet.side`).
- Coverage: **12.2% measured** at peek (budget 25%).

### 6.6 Stands, Roster, Harvests, Map packs, Billing (web)

Mockup for Stands: `stands-1280.html` (`shots/stands-1280-dark.png`, `-light.png`). The others
use the same shell, header, Card and Table specs; their layouts:

- **Stands and areas**: two panes under the topbar. Left 600 (padding 24, gap 16): page header
  (title, muted line "3 stands and 2 areas on 640 acres. Every member's map has them.", Button
  default "Add stand" with Plus), Card "Stands 3" (title 16/600 with a muted tabular count; Input
  `sm` 32 x 220 with Search "Filter stands"), Table: Name (28 type tile `--secondary` + 16 icon,
  name body/500), Type (muted), Area (muted), Status (success "Open" with CircleCheck / secondary
  with the hunter's name / outline "Closed"), actions (ghost icon-sm Ellipsis). Card "Areas 2"
  with an outline `sm` "Draw area" (Pentagon): Name, Stands (right, tabular), Size (right,
  tabular, "3 acres" from `formatAcres`). Right pane: live map, 1 px left `--border`, icon group as 6.4, fit to the property.
  Selecting a row fills it `--muted` and rings that stand in orange on the map (the selected
  stand is this view's second orange use, allowed by rule). Empty: Empty block (TreePine 48,
  "No stands yet", "Add the stands members check in at. Stands are optional.", one default
  "Add stand"). The loading placeholder draws the shape this device kept for the club (an
  admin's Add stand and Draw zone or none, a row per stand and zone, or the empty state at
  none), in the app and in the first paint, so repeat loads never move the cards; a club it has
  not seen draws an admin's page of 3 and 3, which may move once (UI review 2026-12-09, round 4).
  Billing and this page keep their shapes through one per-club helper (`web/src/clubShape.ts`).
- **Roster**: header (title, muted "12 members, 2 admins, 1 guest", default "Invite members"
  with UserPlus). Toolbar row 16 below: Input with Search (280) and Tabs "Everyone 12 / Admins 2 /
  Guests 1" (counts muted tabular). Table: Member (32 avatar + name body/500 + email 13 muted),
  Role (Badge secondary "Admin" / outline "Member" / warning "Guest · 3 days"), Radio (dot + "Heard
  2 h ago", fresh/stale/muted), Joined (tabular muted), actions. Invite Dialog (480): QR 160 on
  white with 12 padding, the link in a read-only Input with an outline icon Copy, expiry Select
  (7 days default), footer: outline "Done". No second invite button or card anywhere.
- **Harvests**: header (title, muted line, ghost "Export" with Download). Filter bar: Select
  "2026 season" (200), date-range Popover trigger (outline, Calendar icon, "Nov 1 to Dec 3"
  tabular; changing a date makes the Select read "Custom range"), right side quiet text "Updated
  2 minutes ago" and a ghost `sm` "Refresh" (RefreshCw). Three summary Cards in a row (Total, By
  species, By stand): title 13/500 muted, value 24/32 600 tabular, a 13 muted breakdown line.
  DataTable: Date (tabular), Species, Hunter, Stand or place, Notes (truncate), actions.
- **Map packs**: header (title, muted "Offline maps members download before they go.", default
  "Build map pack" with PackagePlus). One Card per pack, a 2-column grid at >= 1024: name 16/600,
  Badge (success "Ready" / info "Building" with a 4 px progress bar under the card header, 
  `--foreground` on `--muted` / destructive "Failed"), meta line 13 muted tabular "Aerial · 18 MB
  · updated Dec 1", footer outline `sm` "Share link" and ghost icon-sm menu.
- **Billing**: two columns (plan 1fr, invoices 1.4fr). Alert warning at top while the trial ends
  ("14-day free trial ends Sat, Dec 5. Billing starts then."), and any other notice (past due, set
  not to renew) there too, above the cards on every width. Status carries one 13 muted line only
  when there is something to say (the free trial, the grace period); a paid plan has none and
  reserves no space for it. The loading placeholder draws the shape this device last saw for the
  club (its notice, the status line, the offer to subscribe), in the app and in the first paint,
  so no state moves the cards; a club it has not seen gets the title block and no cards until the
  shape is known, and a placeholder once drawn never changes shape; on that first load only, a
  notice fades in over 200 ms (none under reduced motion). Until Archivo loads, text is
  set in its metric-matched stand-in (`fontFallback`: Arial scaled to Archivo's widths) so lines
  wrap the same before and after the swap (UI review 2026-12-09, round 4).
  Plan Card: "Club" 16/600 + Badge,
  price 24/32 600 tabular "$10 per month" with "or $100 per year" muted, renewal "Renews Jan 5"
  tabular, payment method row (CreditCard 16, "Visa ending 4242", ghost sm "Change"), footer one
  outline "Manage subscription". Invoices Card: Table Date, Amount (right, tabular), Status Badge,
  Download ghost icon-sm; Empty "No invoices yet".
- Phone (< 640): tables become stacked rows (48+, hairlines; top row: name body/500 with the
  actions or a role Badge at its right; under it the 13 muted meta line, empty parts left out
  with their middots, then a status Badge; UAT 12-03); page title 20/28; header actions collapse to one button plus an Ellipsis.

Desktop body size choice (owner decision D2): `admin-body-16-vs-14.html`
(`shots/admin-body-16-vs-14-dark.png`) shows the same Stands content at 16/24 rows 44 (current
rule, specified here) and at 14/20 rows 40.

### 6.7 Public site home

Mockup: `site-home.html` (`shots/site-home-1280-dark.png`, `site-home-390-dark.png`, and the
whole page `site-home-1280-full-dark.png`). Site stays static, no client JS beyond the existing
menu script.

- Header: sticky, 56 tall, `--background` at 85% with blur 12 (static CSS), 1 px bottom
  `--border`. Content max 1152, gutters 24. Brand (logo 24 + 15/600), nav links 14/500 muted in
  32 tall, 10 padding, hover `--accent`. Right: ghost `sm` "Sign in", default `sm` "Get the free
  app". Phone: brand + ghost icon menu button (48 hit); the header's orange button hides because
  the hero's CTA is above the fold.
- Hero, desktop: 744 tall (fills 1280 x 800 under the header), bottom hairline. Background: the
  real USGS orthoimage (AVIF/WebP, 2x, ~1500 wide crop of the sample property) with a left-to-right
  scrim (`--background` solid to 38%, 70% at 55%, 10% at the right). Pitch column max 600,
  vertically centred, gap 24: display 56/60 "See where everyone is hunting, with no cell service";
  lede 18/28 muted, max 480; CTAs 44 tall (default "Get the free app", outline "Set up your
  club"), 12 apart; proof line 14 muted with 16 icons ("Free for parties of up to 3", "Stock
  Meshtastic radios", "iPhone and Android"). Product shot: a phone frame 320 x 692 (radius 48,
  8 padding in `--card`, 1 px HUD edge, shadow-lg plus `0 40px 80px rgba(0,0,0,.45)`), right 96,
  top 64, holding a 2x capture of the real app Map tab at peek (from the app screenshots job).
  At most 5 map labels in it.
- Hero, phone: 32 top padding, display 36/40, lede 16/24, CTAs full width 44 tall stacked 12
  apart, proof line wraps. Phone frame 280 wide, centred 40 below, cropped by the hero's bottom
  edge (no bottom radius), aerial strip behind it.
- Bands: padding 72 0 (64 on phone), 1 px bottom hairline, no alternating fills.
- Bento ("One map for the whole property"): 6-column grid, 16 gap: spans 4+2 then 2+4. Each
  tile is a Card: a 220 tall real UI crop (map with markers; the Check In peek; the layers sheet;
  the Stands page), hairline, caption padding 16 (title 16/600, 15/22 muted line). Phone: one
  column.
- How it works: 3 columns, numerals 28/32 600 muted tabular, title 16/600 12 below, muted body.
- Pricing: h2 with Tabs "Monthly / Yearly" right-aligned on the same baseline (static: two
  anchored sections or `:target`, no JS). Two Cards (max 880 together), padding 24: plan title,
  price 36/40 600 tabular with a 15 muted unit, ticks (Check 16 muted) and a block button:
  outline "Get the free app" / solid "Start your 14-day free trial" (high-contrast, not the
  washed-out secondary; UI Director, 2026-12-03). $10 per month, $100 per year. The page's one
  orange button stays in the hero; on /pricing the trial button is the orange one.
- FAQ: `<details>` rows 56, body/500 summary with ChevronDown 16, hairline below, answer muted.
- Footer: 14 muted, 32/48 padding.

### 6.8 Phone app

Mockups: `app-map-390.html` (`shots/app-map-peek-390-dark.png`, `app-map-half-390-dark.png`,
`app-map-peek-390-light.png`, `app-map-layers-390-dark.png`). iPhone 15 metrics: status bar 54,
home indicator 34. Android uses its own insets; sizes are identical.

**Map tab.** Map from the screen top to the tab bar; chrome starts below the status bar.

- Pill top-left at (12, status + 8), 40 tall, 14/500 tabular, padding 0 14: mesh dot (`fresh`
  connected, `stale` quiet, `--muted-foreground` off), club or party name (500, max 150,
  ellipsis), divider, `Sunset` 14 "4:35 PM" (switches to "Overdue at 5:05 PM" in `--warning` from 30
  min before the overdue time, as today). Tap opens the conditions sheet. Auto-hide rules unchanged.
- Icon group top-right: 40 wide, cells 40 x 48 (Layers, Find me), 97 tall, HUD at 92%.
- Footer: scale + credit 13/500 on halo, 8 above the sheet top.
- Markers: section 3. You = orange dot with its scent cone (primary at 16% fill, 55% 1 px edge,
  120 long, 44 degrees wide, pointing downwind). Labels beside markers (6 gap; side from
  `placeMapLabels`).
- Sheet, `--card`, top radius 12, grabber 36 x 4 at 6 from the top inside a 48 drag zone.
  - **Peek 88**: grabber, 10 gap, then a 48 action row, padding 0 16, gap 8: status block (flex
    1; line 1 16/600 "Not checked in" / "At Big Oak Ladder"; line 2 13 muted "Nobody can see you
    yet" / "Since 3:12 PM · 40 min", tabular), Ask for a Hand (outline min 48 x 48, `Hand` 22 over the word
    "Ask" 13, both `--warning`, accessible name "Ask for a Hand"), Check In (default, 48 tall, min 128 wide,
    MapPin 20 + "Check In" 16/600). Checked in: the same button reads "Check Out" (still the
    one primary). Landscape: this row lives in the 360 side sheet.
  - **Half 350 (0.5 of the 700 map)**: the peek row stays pinned; below it sections with 32 tall
    headers (13/500 muted, bottom-aligned, sentence case "Out now · 3", "Nearest stand"). Rows
    48 with hairlines: 32 avatar with freshness ring, name 16/500, place 13 muted, time 13
    tabular right. Nearest stand: 32 square tile + "Big Oak Ladder" + "240 yd NE · Open" (Open in
    `--fresh`), ChevronRight. Then a row "Log a harvest" (ClipboardList, "Private" muted).
  - **Full 0.88**: same list scrolls; map chrome hides.
- Ask for a Hand flow: a bottom Sheet, never a full-screen takeover. Title 17/600 "Ask for a
  Hand", body "Pings everyone in your party (or club) with where you are." warning-tint Alert
  with the hand icon; two buttons: outline "Cancel", secondary "Send" with a 3-second
  hold-to-send ring in `--warning`. No red, no siren, no flashing, no "Emergency" or "SOS".
- **Layers sheet**: 404 tall (fits half on a 390 x 844). Header 48: "Map layers" 17/600, ghost
  icon close (X). Thumbs 72 x 48 as 6.4, 12 apart, padding 8 16. Credit 13 muted. Rows 48
  (icon 20 muted, label 16, Switch 40 x 24): Stands, Club areas, Hunters checked in, Wind and your
  scent; last row "Saved on this phone" with "Oak Ridge, 18 MB" and ChevronRight.
- **Check In flow** (sheet at half, map peeks above): title 17/600 "Check in"; a 2 x 2 grid of
  mode tiles 72 tall (radius lg, `--border`, icon 20 + label 16/500; selected: `--accent` fill +
  1 px `--foreground` edge, not orange): At a stand, In an area, Right here, On the move. Under it
  a 48-row list of stands (nearest first, distance tabular, "Open"/"Dale B." status), then one
  default block Button 48 "Check In at Big Oak Ladder". The overdue time shows as a muted 13 line
  ("Overdue alert at 5:05 PM, 30 min after sunset"); never shooting hours.
- **Chat tab**: map strip 96 at the top (existing `chatMapStrip`), thread below: messages body
  16/24, sender 13/500 muted with tabular time; own messages right-aligned on `--muted` with radius
  12 (4 on the tail corner), no orange edge; others on `--card` with a hairline. Composer: 44
  Input (radius full), 40 icon Button secondary Send; delivery ticks 14 muted.
- **Club map editor** (app and web): a top HUD bar replaces the pill: 40 tall, radius full, "Edit
  map" 14/600 + ghost sm "Done". Bottom tool row in the sheet at peek: Tabs-style segmented
  "Stand / Area / Property line" (40), then hints 13 muted. Drawing keeps `mapChrome.draw`
  (corners 9 radius in 48 hit squares, dashed open line) in `--map-line` with the selected corner
  in `--primary`. Primary in this mode: the one default "Save" when the shape closes.

### 6.9 Map chrome coverage

Measured on the mockups with `docs/design/tools/coverage.mjs` (same union-of-rects rule as
`coveredFraction`):

| Screen | Map | Chrome | Budget | Last CI run |
|---|---|---|---|---|
| Admin My club desktop 1280 x 800 | 670 x 782 | **3.1%** | 15% | n/a |
| Web My club phone 390 x 844, peek | 390 x 788 | **12.2%** | 25% | n/a |
| App Map tab 390 x 844, peek | 390 x 700 | **19.5%** | 25% | 20.5% |
| App Map tab, half (reported only) | 390 x 700 | 56.9% | report | |

The app's peek is the largest part (88 x 390 = 34,320 px of the 52,000 covered). Expected for
landscape 852 x 393 with the 360 side sheet at peek: about 12%.

## 7. Motion

Unchanged durations (120 hover, 200 menus and sheets, 150 chrome fade, ease-out). Sheets move
with the existing spring. Under reduced motion: no transforms, instant. No ambient motion except
the you-dot halo, which is static under reduced motion.

## 8. Build checklist (per phase, from the director's plan)

- Generated tokens, CSS and app theme from theme.ts; parity test; contrast test green with these
  values (both themes, including the daylight 7:1 rule).
- Measure in every PR: default Button 36 desktop / 40 touch, Check In 48, every touch hit 48.
- Screenshots at 1280, 768, 375/390 and 851 x 393, both themes, beside these mockups.
