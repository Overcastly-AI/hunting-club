# Design: Map-first

> Colour values here are superseded by the shadcn redesign (docs/design/redesign-spec.md 1.2, built in Phase 1a; `packages/design/src/theme.ts` is the source). Phase 1 rewrites this file from the redesign spec.

The owner approved this direction on 2026-11-27. It is the visual source of truth for the app, the club admin and the public site, and it supersedes the visual spec in docs/UI_REDESIGN.md (whose structure, layout and accessibility requirements still apply). The values below live in `packages/design` (see "Tokens in code" at the end); the static mockups, their screenshots and the tools that built them are on the `design-map-first` branch under `docs/redesign/directions/map-first/`.

One direction for the site, the club admin and the phone app. It follows the owner's note after the P1b kit, First Light and Tag Board were turned down: "Go more onX and research what is out there." The research is in [docs/redesign/research/README.md](redesign/research/README.md). These are static mockups, not production code. Member names, counts and dates are sample data.

## The idea

The map is the product, so the map is every screen's background and everything else is equipment bolted over it. There is no illustration and no decoration. The chrome is small, dark and dense, like the face of a handheld GPS, and it reads out numbers.

What makes it ours and not a copy of onX is what is on the map. Their map shows land. Ours shows people: who is out, where, and how long ago their radio was heard.

## Palette

Dark is the default. The aerial picture is the same in both themes; only the chrome changes.

Dark, "gunmetal":

| Token | Hex | Job |
|---|---|---|
| pit | #0B0E10 | Page, tab bar, admin rail, text fields |
| plate | #14191C | Anything floating on the map; sheets; panels |
| raised | #232B30 | Secondary buttons, table heads, the selected row |
| edge | #7F8B91 | Outlines of controls (5.1:1 on plate) |
| ink | #F3F1EA | Text (15.7:1 on plate) |
| quiet | #AEB7B6 | Second-line text (8.6:1 on plate) |
| blaze | #FF7A1F | You, the main action, the selected item. Text on it is #160E06 (7.3:1) |
| lantern | #F5C04E | Ask for a Hand; a position that has gone stale |
| fresh | #4ADE80 | A position heard just now; "Open"; mesh connected |
| wind | #8EC5FF | The wind arrow |

Daylight, "overcast": a cool grey-green white, chosen for glare. It is not cream.

| Token | Hex | Job |
|---|---|---|
| pit | #DCE1DF | Page, tab bar, rail |
| plate | #FBFCFB | Floating chrome, sheets, panels |
| raised | #E7EBE9 | Secondary buttons, table heads |
| edge | #66706C | Outlines of controls |
| ink | #0E1416 | Text (18.1:1 on plate) |
| quiet | #3D4845 | Second-line text (7.2:1 on pit; 7:1 or better on every daylight surface) |
| blaze | #FF7A1F | Same orange, always with an ink outline so its edge passes 3:1. Orange text becomes #A8420A |
| lantern | #6B4C00 on #FBE7B0 | Ask for a Hand |
| fresh / wind | #157F3C / #1B5EA6 | Darkened to pass on white |

Every pair the direction draws (text 4.5:1, control edges and rings 3:1) is checked in both themes by `packages/design/scripts/__tests__/theme.test.ts`, which fails the build if one drops under its threshold. On the branch, `node docs/redesign/directions/tools/contrast.mjs` checks the mockups' own copy of the tokens.

## Archivo

One family, with a rule that carries meaning: words are set at normal width, and anything measured is set condensed with tabular figures.

| Role | Size | Width | Weight |
|---|---|---|---|
| Site headline | 50 px (36 under 640 px wide; 30 on a phone either way up) | 88 | 800 |
| Page and sheet titles | 23 to 38 px | 88 | 800 |
| Body | 17 px / 1.5 (16 in the phone) | 100 | 450 |
| Buttons | 17 to 20 px | 92 | 750 to 800 |
| Readouts: times, distances, counts, "2 min" | 17 to 23 px (46 for a price) | 76 | 700 |
| Marker plate, first line | 15 px | 86 | 800 |
| Marker plate, second line; map labels | 13 to 14 px | 78 to 90 | 600 to 750 |
| Tab labels | 14 px | 90 | 650 |

Text is left aligned everywhere. Mixed case throughout; no capitals-only labels.

## Layout

```
Phone, Map (at rest)                Phone, drawing a property line
+----------------------------+      +----------------------------+
| 2:24                       |      | 2:24                       |
| (o Pine Ridge  2h 14m sun) |      | (Drawing line [Done][Cncl])|
|                     [Lyr]  |      |                            |
|  [DB]               [Me ]  |      |   +---+                    |
|       (DB) Creek Stand     |      |   |   +----+  vertices     |
|     (RT)                   |      |   +--------+               |
|          (o) You  \ scent  |      |                            |
|                            |      | [Undo] [Close shape]       |
| |_500 ft_| (c) USGS        |      +----------------------------+
+----------------------------+      | Line name, area, editor    |
| ---- Not checked in  5 out |      | fields (sheet at half)     |
| Map | Chat | Check In |Club|      | Map | Chat | Check In |Club|
+----------------------------+      +----------------------------+

Admin, My club (1280; the map chrome follows "Map chrome" below)
+---------+------------------------------------+------------------+
| mark    | [Pine Ridge Hunt Club        ]     | Out now   5 of 14|
| My club | [412 acres, 7 stands, 2 areas]     | (DB) Dale B. 2min|
| Roster  | [Sunrise|Sunset|Wind|Temp    ]     | (RT) Ray T.  9min|
| Stands  |                                    | (JH) June H. 3min|
| Harvests|        the property, live          | ...              |
| Packs   |     line, areas, stands, people    | Alert at 5:08 pm |
| Billing |                                    | Needs you       3|
|         | |_500 ft_|     [Clubhouse radio]   | row     [Review] |
| Dale B. |                                    | row     [Extend] |
+---------+------------------------------------+------------------+

Site, home (1280)
+-----------------------------------------------------------------+
| mark Hunt Club Mesh  The map For clubs Pricing  [Sign in] [Get] |
| +------------------+        the same live map, full width       |
| | See where        |   (DB) Creek Stand       (TA) My spot      |
| | everyone is      |        On the move (RT)                    |
| | hunting ...      |           (o) You        (MW) Powerline    |
| | [Get the app]    |                  [Sunrise|Sunset|Wind|Temp]|
| +------------------+                  [Mesh: 3 radios, 12s ago ]|
| What you see on the map      legend: you, fresh, stale, stand,  |
|                              property line, club area           |
| phone screenshot             1 Pair  2 Scan  3 Check in         |
| Free for hunters         |   For hunting clubs                  |
+-----------------------------------------------------------------+
```

On a 390 px screen the same pieces stack: the map on top, the panel rising over it as a sheet.

## Principles

1. The map is the page. On the phone, the site hero, the sign-in page and My club, the map runs edge to edge and the interface floats on it. Nothing frames the map, and the chrome over it stays inside the coverage budget (see "Map chrome" below).
2. Plates, not cards. A plate exists only because something has to float over imagery. Away from the map (roster, pricing) the content is a table with hairlines, with no boxes around the parts.
3. Read out, do not decorate. A value that matters is a number in a labelled cell. Over a map the readout collapses to one next time in the top pill ("Sunset in 2h 14m"); the full cells (sunrise, sunset, overdue at, and wind and temperature where we have a forecast) are in the pill's card, the side panel or the site hero.
4. A ring that tells the truth. Solid green means the radio was heard just now. Broken gold means it was not, and the plate says how long ago. An old position is never drawn as a live one.
5. Orange has three jobs: you, the main action, the selected item. One orange dot on any map.
6. Every control is 48 px or more. Over the map, controls are icons with an accessible name and a tooltip, so the map is not buried under words; away from the map, controls carry a word.

## Map chrome

The UI Director's review (owner-backed, 2026-11-28) found the map buried in chrome: on web My club at 500 px a title card, the sun strip and a two-row tray of labelled buttons covered about 65 to 70% of the map. These rules replace the earlier "one plate of labelled controls" and "strip on every map" rules, on the app and the web alike. Every number here is in `mapChrome` (`packages/design/src/mapChrome.ts`), and the web gets them as `--map-chrome-*` variables; nothing retypes them.

1. **Budget.** At rest, and while drawing or placing a stand, chrome may cover at most 25% of the map at 390 by 844 (the phone, and the web at 390 and 500, and every phone on its side: iPhone 15 at 852 by 393 and Pro Max at 932 by 430, and the same two in Safari with its bars showing, 734 by 343 and 814 by 380, `PHONE_VIEWPORTS`, the shortest maps), and at most 15% at 1280. The web's shoot holds every one of those sizes to it. The map is the area between the status or app bar and the tab bar. Overlaps count once. `coveredFraction` and `measureCoverage` in the same file measure it from the overlay rects; each surface has an automated layout test that fails above budget, and every map PR reports the measured percentage.
2. **One top pill**, 48 px tall, at most 300 px wide, 12 px from the edges. It shows the mesh status dot, the club name and the next time (`nextTimeReadout`, one formatter for the app and the web): "Sunset in 2h 14m" from three hours before sunset, "Sunset 4:34 PM" before that, or the overdue time while someone is checked in. Tapping it drops a card with Sunrise, Sunset, Overdue at, the mesh detail and a Party link. On the web the app bar (phones) already names the club, so the web pill shows only the next time, about 200 px wide; its card runs to the icon stack's left (at most 480 px), as the app's does, so Layers and Find me stay in reach while it is open (a tap on the map or Esc closes it), in 15 px tabular figures, so no cell wraps on a 375 px phone. A desktop has no pill: the conditions are always in the side panel's Today section. The web has no wind or temperature (no forecast host in the CSP), so its card is Sunrise, Sunset and Overdue at.
3. **One right-edge icon stack**: 48 by 48 icon buttons, 8 px apart, 12 px from the edge, each with an accessible name and a tooltip. On touch, Layers and Find me only. On the desktop, Layers, a split zoom (+ over -, 48 by 96) and Find me. The Layers popover holds Topo or Aerial, show or hide for stands and areas (and people in the app), and Fit property, about 220 px tall; it opens beside the stack, never over it or Find me, and a map tap or Esc closes it. The web remembers Topo or Aerial per browser. Touch zooms with the fingers, so it needs no buttons: a pinch anywhere on the map (on a stand or a corner too) zooms about the fingers' midpoint, a double tap on the ground zooms in a level (not while taps draw), and the whole map takes every finger (`touch-action: none`), so the page itself never zooms. Every zoom stops at the basemap's range (`VIEW_ZOOM`).
4. **One bottom sheet with detents** on phones: peek, half and full (50% and 88% of the map). The peek is per surface (`sheet.peekBySurface`): 64 px on the web (the grabber and one summary line); 104 px in the app (the 48 px grabber zone with one status line, over a 56 px row of Check In or Check Out and a 56 by 56 Ask for a Hand). On a short window (a phone on its side: under 1024 wide and under 480 tall, `isShortWindow` in the app and `SHORT_MEDIA` on the web, one rule) the web's peek is shorter, from the same constant (`sheetPeek(surface, true)`): 48 px, just the grabber zone with its one line in it. The app keeps its 104 px there, the status line over Check In and Ask for a Hand: its peek is the 360 px side sheet, under a tenth of the map, and a 360 px row has no room for the status beside both buttons (Check In's word broke letter by letter). Every target stays 48 px or more, and no button's word wraps. The tab bar is also one tap target tall there, on the app and the web alike (`MOBILE_TAB_BAR_HEIGHT.short`, 48 px over the safe area, each word beside its icon, as iOS does on its side), so the short map keeps more of its height. In the app, half holds Change spot, Log a harvest and the nearest stand, and full adds everyone out; Check In is a screen the sheet opens, not a tab. The grabber zone is 48 px; a drag snaps to the nearest detent, and a flick faster than 0.5 px per ms moves one detent its way. On the web at phone widths the My club side panel is this sheet; the desktop keeps the side panel. The web's peek leads with what the admin acts on ("Overdue at 5:06 PM" and a "3 need you" chip that opens the list); counts are in the body. The "3 need you" chip opens the sheet to half, scrolled so Needs you is at its top. At full the sheet covers the map and the pill, the stack and the footer hide: only peek and half show map chrome. On the web the full sheet's header is just the grabber and a Show less button (the app bar already names the club, so the sheet never repeats it; the app, with no app bar over its map, keeps the club's name there), and Show less lowers it to half on the app and the web alike. Raised from its peek while editing, the sheet opens at the top of the editor's fields (a stand's name and type first). Mouse, touch and pen drag it alike.

   **On a short window the sheet is a side sheet** (`sheet.side`, laid out by `sheetLayout`, one rule for the app and the web). A full-width peek took a fifth of so short a map (the web's My club was at 30.9% in Safari on an iPhone 15 on its side), so the sheet docks to the map's bottom left, 360 px wide (inside the safe area in the app, beside the notch), and the map stays open beside it: the peek takes under a tenth of the map. It rises to three quarters of the map's height at half (half of so short a map showed two rows) and, at full, to its whole height, where it stands beside the map rather than over it, so the stack and the footer stay and the pill moves beside it once the sheet reaches it. The footer line sits on the map's bottom beside the sheet instead of riding it. Check In, Ask for a Hand (app) and the peek's line, the chip and Show more (web) stay in the peek, every target 48 px or more. At every detent the plan's fit and the cross keep to the open map beside it (`openMapInsets`: the pill, never wider than the sheet's column, sits over the column), so the open map is the map's whole height, and raising the sheet never moves the map. On any window the map keeps its view when the sheet rises: only the map's size, what it draws or Fit property refits it. Layers there puts its two switches in one row, so the whole panel, Fit property included, stands in the short map beside the stack.
5. **Auto-hide.** Panning, zooming or rotating fades the pill, the stack and the footer to nothing (opacity 0, not a dim) over 150 ms; they come back 1.5 s after the last move, or on a map tap. The sheet's peek never hides. The chrome stays pinned during an active alert, while the mesh is quiet, and from 30 minutes before an overdue time. Under reduced motion it is instant.
6. **One footer line**: the scale bar and the attribution on one line at the bottom left, 8 px clear of the sheet's top, moving with the sheet (beside a side sheet, on the map's bottom to its right). Nothing covers the attribution. The map key is a folded "Map key" line in the sheet or panel, never on the map.
7. **Editing is its own mode.** The header row of the side panel's (or sheet's) Stands and areas section has one "+ Add" menu: Add stand, Add area and Draw (or Edit) property line; never on the map. While drawing, the stack hides, the pill becomes one line ("Drawing property line" with Done and Cancel) and may run the map's width, the editor's fields are in the sheet or the panel, and the draw bar fits the same budget. The Map tab opens on the property the same way, fitted to the open map (Fit property's padding), and fits it again only when the map's size or the property changes. Each editor opens with the property (a saved area's editor: the area itself) filling the open map (`openMapInsets`, shared with the app's Fit property: above a bottom sheet, beside a side sheet, a corner's 48 px target clear of every edge), and the cross where Add corner and Put at the cross put things is the middle of that open map, not of the whole map under the sheet. Every editor opens with the sheet at its peek, the stand editor too: placing comes first, so the cross keeps the map, and the peek's draw bar holds what to do next and Put at the cross (48 px). A stand's name and type are a Show more away, and Done raises them if the name is missing. Opened at half, the stand editor covered 55 to 58% of the map on every phone, upright or on its side, with the cross under the sheet on a phone on its side; at its peek it is 11 to 19%, within the 25% budget, so it needs no budget of its own. With the fields shown (half) the side sheet keeps the cross and the stand in the open map beside it (33% on an iPhone 15 in Safari on its side; reported, not budgeted, like any raised sheet). The app has the same editor for club admins (the Club tab's Edit club map: the property line, stands and areas, each area added, redrawn, renamed or deleted after a confirm step), with the same tools, words and rules from `@huntclub/shared` (`draw.ts`, `standDraft.ts`, `areaDraft.ts`, `EDIT_MENU`, `DELETE_CONFIRM`) and the same sheet (`sheetLayout`); its peek holds the one Add button (spoken "Add or edit on the map"), which raises the sheet to the menu and the club's areas, and at rest an area's name on the map opens it too. A corner's dot, the dashed open line and the cross are `mapChrome.draw` on both. Every member's Map tab draws the club's property line (`boundary`) and its areas (`areaOutline`, the web plan's dotted outline) read only, from the phone, offline.
8. **Stand labels.** Below zoom 15, or where two labels would overlap, stands are icons only; the name shows on a tap or once zoomed in. A label is at most 140 by 32 px: no box, 13 px semibold text on a 2 px halo (theme `text` on `plate`: light on dark in the dark theme, dark on light in daylight), 6 px from a 32 px marker whose tap target stays 48 px (`mapChrome.labels`), on the marker's left where the right would cross the map's edge. An area's name is drawn the same way (13 px semibold on the same 2 px halo, shown from the same zoom 15), letter-spaced 0.06 em so it reads as a place over the ground (`labels.area.letterSpacing`; the one letter-spaced text in the product, and mixed case). It sits just inside its north edge; where it would cover a stand or a stand's name it moves up or down by at most 48 px, else it hides (`placeAreaLabels`), so a tap there always lands on the stand. Names give way to the sheet: a stand's name goes on the side clear of the sheet and its footer line's row (`sheetCovers`, the rects `openMapInsets` keeps clear), else it hides; an area's name moves or hides; a hunter whose marker is on the sheet keeps the ring but not the plate (`plateClear`). The app and the web place every name with one shared rule (`placeMapLabels`, over `standLabelLayout`, `visibleLabels` and `placeAreaLabels`). Where stands' 48 px targets overlap (a low zoom, or stands a few metres apart), no stand hides another: a tap on any of them asks "Which stand?" and lists them all, one 48 px row each, and a row opens that stand (`standGroups`, `STAND_PICKER`; a sheet in the app, a plate beside the stand on the web). On the web, Enter, Space or a screen reader opens the named stand at once.
9. **The web at phone widths.** The My club map fills the viewport between the app bar and the tab bar. The panel is the sheet, never a page that scrolls under the map.
10. **The property line on Topo.** On a light basemap the line is wider and solid white over a dark halo, with a 2 px inner line (`boundary.onLight`), so it reads on paper.

## The one memorable element

The freshness ring with its plate: "Creek Stand / Dale B., 2 min ago". It is the only thing here that no other hunting app has, because none of them hears from people by radio. It is on the map, in the admin's "Out now" list, in the roster table and in the site's legend, always drawn the same way.

## What it draws from the research

| Finding | Where it shows |
|---|---|
| The genre is a full-screen map, floating controls and a bottom sheet | Every map screen |
| Charcoal and orange is the genre's uniform, not onX's own | Kept, with our orange and near-black text on it |
| Readouts in hairline-divided cells (Gaia, Garmin, BaseMap) | The conditions card under the top pill, and the side panel |
| Layers as a sheet: three basemap thumbnails, then on/off rows | Phone, layers open |
| A right-edge stack of map controls | Layers and Find me (plus split zoom on desktop), one icon each |
| A ring around a person, a tag with the name | Made to mean freshness |
| Sites sell with the map and one sentence per feature | The hero is the live map; features are a legend |
| A plan comparison table with ticks | Pricing |
| Nobody shows sunrise and sunset on the map | We do, as the next time in the top pill |

## Deliberately different from onX

| onX | Map-first |
|---|---|
| Red-orange #FF3300 with white text, used across the brand | Hunter orange #FF7A1F with near-black text, three jobs only |
| A wordmark bar across the top of the map | No logo on the map. The top is one pill: mesh dot, club name, the next time |
| A floating pill tab bar with five tools | A docked bar with three tabs: Map, Chat, Club (Check In opens from the map's sheet) |
| Round floating buttons | Squared 48 px icon buttons in one right-edge stack, each with a name and tooltip |
| Teardrop pins | Hunters are circles, stands are rounded squares, each with a plate |
| Photo avatars with a decorative ring | Initials, and the ring states how fresh the position is |
| White sheets over the map | Dark sheets by default; white only in the daylight theme |
| Parcel lines, owner names, agency tints | One line: the club's own, white with an orange inner line. Dotted club areas |
| Atlas Grotesk; condensed capitals for posters | Archivo; mixed case; condensed only for numbers |
| Charcoal with contour-line texture | No texture anywhere |
| Phones cropped in circles; a sale strip | The hero is the map at full width with live markers on it |
| Wind as a dial and a calendar of good and bad days | Wind as a readout and a scent cone from your own dot |
| An SOS add-on, sold in the tools sheet | Ask for a Hand: gold, a hand, "Pings club members". No red, no siren, no "SOS" |

## Hard rules, checked

- Archivo only (`packages/design/fonts/Archivo-Latin.woff2`).
- Every colour is a token (`packages/design`; in the mockups, the top of `styles.css`). The aerial stand-in's picture values are in the mockups' `tools/build.mjs`, since they are imagery, not interface.
- Body text is 16 px or more; map text is 13 px or more; tab labels and second lines in sheets are 14 px.
- Map chrome stays inside the coverage budget: 25% of the map on phones, 15% at 1280, measured by a test.
- Buttons, tabs, switches, list rows and the slider are 48 px or taller. Hunter markers are drawn at 42 px and stands at 38 px so the map stays readable; in the build their tap area must be padded to 48 px.
- Sunrise and sunset only. "Sunset in 2h 14m" and "5:08 pm, sunset plus 30 minutes" are the only derived times. No legal shooting hours, no first or last light.
- Ask for a Hand is gold on a dark gold wash with a hand icon and names who it pings. The only red is the unread badge and the north arrow.
- Dark first. Daylight is cool white and grey, not cream.
- Location: the sheet says "Nobody can see you yet" until check-in.

## Self-critique against the generic tells

- Cream with a serif and terracotta: none of it.
- Near-black with one bright accent: this is the nearest risk, and the brief asks for it. What keeps it from being the default: the dark is only the chrome, the page is mostly aerial green and tan; there are four working colours with fixed meanings (orange, gold, green, blue); and the daylight theme is a full second look.
- Broadsheet hairlines and zero radius: no. Hairlines only divide cells and rows.
- The SaaS card kit: no cards. Three radii with jobs: 6 px for a marker plate, 10 to 12 px for controls and plates, 16 px for the top of a sheet. Shadows only under things floating on imagery.
- Template chrome: no eyebrow labels, no capitals-only labels, no middle dots, no arrows on links, no monospace. Numbers are condensed Archivo.
- Big number with a small label as a hero: the strip is small and is real, checked-every-morning data, not a vanity stat.
- Numbered markers: used once, for the three steps, which are a real sequence.

Changed after reviewing the plan and the first screenshots:

- The first aerial read as camouflage cloth. The canopy is now small lit crowns over a slow tone, which reads as timber from above.
- The plan had a contour-line backdrop on the site. Research showed four competitors using it, so it was cut.
- Toggles were orange. With five in a row that broke the three-jobs rule, so "on" is now ink.
- The roster had a Role column. It pushed the table under the locator map, and the role reads better under the name.
- The hero's strip covered a stand at the top right, so it moved to the lower right where the property is empty.
- Chat was a plain thread. A strip of the map now sits above it, so a message and a position are read together.

## Mockup files (on the `design-map-first` branch)

| File | Shows |
|---|---|
| `phones.html` | The app: Map, Map with layers open, Chat, Check In |
| `home.html` | Site home |
| `pricing.html` | Pricing |
| `signin.html` | Admin sign-in |
| `club.html` | Admin, My club |
| `roster.html` | Admin, roster |
| `styles.css` | Tokens, the map, shared chrome, the phone |
| `pages.css` | Site and admin layout |

Screenshots sit beside each page at deviceScaleFactor 2: `<page>-1280-<theme>.png` and `<page>-390-<theme>.png` for the five web pages, and `phone-map`, `phone-layers`, `phone-chat`, `phone-checkin` (390 by 844 each) plus `phones` (all four) for the app. Themes are `dark` and `daylight`.

To rebuild, from the repo root:

```
node docs/redesign/directions/tools/build.mjs
node docs/redesign/directions/tools/contrast.mjs
NODE_PATH=/opt/node-tools/node_modules node docs/redesign/directions/tools/shoot.mjs map-first
```

The tools and `shared.css` come from the `design-directions` branch and were extended, not forked: `build.mjs` gained the `world` part (the aerial stand-in and the sample club, one list shared by every page) and the `mark` part (the logo from `packages/design`); `shoot.mjs` and `contrast.mjs` gained this direction's pages and pairs. The First Light and Tag Board mockups are not on this branch.

## Open points for the build

- The aerial is a drawn stand-in. Real USGS imagery is busier, so marker plates may need the full 94% backing they have here.
- "2 h 14 min until sunset", the "Needs you" list and the roster's locator map are proposals, not things the product shows today.
- The spec's top bar put the club button beside the conditions panel, and the mockups made them one plate with two rows. Superseded by "Map chrome": one top pill, conditions in its card.
- The spec's cream light marketing band (#F4F1EA) is gone. Since M4 the site is drawn in the theme tokens, dark or daylight by the device setting, and `lightColors` is removed.
- The site hero's aerial is `@huntclub/design/aerial` (the same stand-in as the mockups, served as one SVG file); real imagery replaces it later.

## Tokens in code

`packages/design` holds every value above; the web gets them as generated CSS variables (`--theme-*`) and the app as React Native styles. Token names stayed the same wherever the meaning did; the direction's names map to them like this:

| Direction | Theme token (`themes.dark` / `themes.light`) | CSS variable |
|---|---|---|
| pit | `canvas` (page, tab bar, rail, text fields) | `--theme-canvas` |
| plate | `plate` (was `surface0` and `surface1`: cards are gone) | `--theme-plate` |
| raised | `raised` (was `surface2`) | `--theme-raised` |
| (raised while pressed or hovered) | `pressed` (was `surface3`) | `--theme-pressed` |
| hair | `borderSubtle` | `--theme-border-subtle` |
| edge | `borderControl` | `--theme-border-control` |
| ink / quiet | `text` / `textSecondary` (`textTertiary` for disabled only) | `--theme-text`, … |
| blaze, on-blaze, blaze-ink, blaze-edge | `accent`, `onAccent`, `accentText` (and `focusRing`), `accentBorder` | `--theme-accent`, … |
| lantern / lantern-wash | `warning` / `warningTint` (Ask for a Hand) | `--theme-warning`, … |
| fresh / stale | `fresh` / `stale` (new) | `--theme-fresh`, `--theme-stale` |
| wind | `wind` (new; `info` has the same values) | `--theme-wind` |
| alert / on-alert | `alert` / `onAlert` (new; `danger` stays for destructive actions) | `--theme-alert`, … |
| lift (shadow colour) | inside `shadowPlate` (was `shadowCard`), `shadowPopover`, `shadowDialog` | `--theme-shadow-plate`, … |
| map-text, halo, water-text | `colors.text`, `colors.mapHalo`, `colors.waterLabel` (the map's own colours) | `--color-*` |

Type: `textScale.readout` (23 px) and `readoutInline` (17 px) are condensed to 76% with tabular figures; titles are 88%, buttons (`button`) 92%, tab labels 90%, marker plates (`markerName`, `markerDetail`) 86% and 78%; words (`body`, `bodyLarge`, `label`, `caption`) are at normal width. Body is weight 450. No monospace: invite codes are Archivo with tabular figures.

Shape: `radii.sm` 6 (marker plate, badges), `md` 10 (controls), `lg` 12 (plates), `xl` 16 (sheet tops, dialogs), `full` for round things; `sizes.controlBorder` 1.5 px and `selectedBorder` 2 px; markers `hunterMarker` 42, `standMarker` 38 (radius 9), `youDot` 24, `opacity.markerPlate` 0.94; buttons `BUTTON_HEIGHT` 48 / 52 / 64.

The web component kit (`web/src/components/ui`, dev-only page at `/app/#/_kit`) is drawn in this look; screenshots at 1280 and 390, dark and daylight, are in `docs/redesign/m1/`.
