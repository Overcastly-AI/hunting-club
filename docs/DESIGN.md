# Design: field instrument on shadcn/ui

The visual system for the club admin, the public site and the phone app. The build spec, with every
measurement, is [docs/design/redesign-spec.md](design/redesign-spec.md); its departures from the UI
Director's order and the owner decisions are [docs/design/decisions.md](design/decisions.md); the
mockups are `docs/design/mockups/`. This file is the doctrine: what the system is, the rules that
shape every screen, and the field rules that do not change with the look. Where this file and the
spec disagree on a number, the spec wins.

Base: shadcn/ui ("new-york", Tailwind v4, CSS variables) on the web and the site, from one kit in
`packages/ui`; the app hand-ports the same components with the same names, variants and sizes. Every
value comes from `packages/design` (see "Tokens in code").

## The idea

A field instrument, not a web form. The map is the product, so on a map the chrome is a few small,
dark-glass objects floating on real imagery: one pill, one joined icon group, one sheet. Type is
Archivo at normal width, set small and tight, with tabular figures on everything measured, like a
GPS readout. Surfaces are a quiet loden-tinted charcoal ladder (dark, the default; the web admin
opens dark on a fresh browser, `WEB_DEFAULT_THEME_PREFERENCE`) or clean white on
a faint grey-green page (daylight). Hairlines separate; boxes are rare. Blaze orange is the one bright
thing on any screen: the main action, you on the map, or the selected stand.

What makes it ours and not a copy of onX is what is on the map. Their map shows land. Ours shows
people: who is out, where, and how long ago their radio was heard.

## Palette

Values: `packages/design/src/theme.ts` (the one source), mapped to shadcn's variables in the spec's
section 1.2 and generated into `packages/ui/src/theme.css` and the app's theme. Jobs, not hex:

- **Surfaces, dark (field):** `background` (page, sidebar, tab bar), `card` (cards, popovers, sheets,
  the admin inset, the HUD at 92%), `muted` (secondary buttons, tracks, the selected table row),
  `accent` (hover and pressed fills, the selected nav item). Daylight is white cards on a faint
  grey-green page (`#F6F7F5`), never cream and never a grey wash.
- **Words:** `foreground`; `muted-foreground` for second lines (7:1 or better on every daylight
  surface); `placeholder` for placeholders only.
- **Edges:** `border` for hairlines (decorative); `input` (3:1) for the edge of every control.
- **Orange (`primary`):** the one main action per view, you on the map, the selected stand. Text on
  it is near-black (`primary-foreground`); white on orange is banned. A switch that is on is
  `foreground`, never orange; the current nav item is `accent`, never orange.
- **Meaning:** `fresh` (heard just now), `stale` (not heard lately), `warning` (Ask for a Hand),
  `destructive`, `success`, `info`, `alert` (unread badge, north arrow), `wind`, and the map's own
  `map-line` and `map-casing`. Status is never colour alone: an icon and a word go with it.

- **Red light (app only, Settings → Theme, WP7):** a third theme, `redTheme`, for before dawn: deep
  reds on near-black (`#060101`), nothing bright, white or blue, every token's luminance at most
  0.35. Status keeps its icon and word, since every colour is a red; Ask for a Hand takes the
  warmest tone (`warning`) with its hand icon and words, never an alarm. The map follows it
  (`mapPictures.red`): imagery greyed and dimmed (`RED_LIGHT_IMAGERY`) under a red veil, and the
  map's labels, lines and areas in its reds. The QR code stays dark on light so a camera can read
  it. The web keeps System, Dark and Light.

Every pair (text 4.5:1, control edges and rings 3:1, the daylight 7:1 body rule) is checked in every
theme by `packages/design/scripts/__tests__/theme.test.ts`; `docs/design/contrast-table.md` is
generated from it.

## Archivo

One family at normal width (`font-stretch: 100%`; the width axis is never set), weights 400, 500 and
600 only for words; the wordmark alone is 800 (`UI_BRAND_WEIGHT`: the web lockup and the app's
first-run header, Design and UI Director, review of #556). Headings are 600 with negative tracking. Sentence case everywhere; no capitals-only labels.
`font-variant-numeric: tabular-nums` on every time, distance, bearing, count, acreage, coordinate and
price. The scale (`uiTextScale` in `packages/design/src/ui.ts`, Tailwind's `text-<style>`) has a
desktop size (1024 and wider with a fine pointer) and a touch size:

| Style | Desktop | Touch | Used by |
|---|---|---|---|
| `display` | 56/60 | 36/40 | site hero |
| `page-title` | 24/32 | 20/28 | every page's h1 |
| `title` | 16/24 | 16/24 | card, section, plan titles |
| `brand` | 20/24 | 20/24 | the app's name beside the logo, at 800 |
| `body` | 16/24 | 16/24 | words (14 on the desktop admin only if the owner approves D2) |
| `label` | 14/20 | 16/20 | buttons, labels, nav items |
| `field` | 16 | 16 | text typed into an input (iOS zooms into anything smaller) |
| `small`, `section-head`, `table-head`, `badge`, `tab-label` | 13 | 13 | captions, second lines, headers, the tab bar |
| map labels | 13 | 13 | on a 3 px halo in the map style's picture |

**Nothing is under 13 px, on or off the map.** Text is left aligned.

**Text size** (app, Settings → Text size, WP7): Same as my phone, or 100% to 200% in steps of 25
(`textScaleFor` in `packages/design/src/textSize.ts`). Every style above scales from its base, so
map labels never drop under 13 px and body never under 16; the total with the phone's own setting
stops at 200%. The screens are checked at the app's 200% with the phone at 100%, as at the phone's
200%.

## Controls: drawn size and hit area

The drawn box follows density; the **hit area is 48 x 48 on any touch input** (owner rule), added
invisibly and centred, never by inflating the box (the `hit` utility on the web, `hitSlop` in the
app). A default Button is 36 tall on a desktop and 40 on touch; Input 36 and 44; Check In 48. On the
Check In screen the mode tiles and the slide are 54 for a gloved thumb (`sizes.modeButton`,
`sizes.slideTrack`; Design, 2026-12-17), the slide on a plate (`card`, radius 16, 1 px `border`). Rows
that touch are 48 tall on touch so neighbouring hit areas never overlap (sidebar items, menu rows,
list rows in a panel, the tab bar's 56). Edges are 1 px; 2 px only for the focus ring, a selected
basemap or stand, the freshness ring and the tab bar's mark. The full table is the spec's section 3,
and `web/scripts/shoot.ts` measures it in a real browser.

## Layout

- **Admin shell** (`web/src/shell`): beside the sidebar (`SIDEBAR_MEDIA`, Tailwind's `docked:`), the
  shadcn Sidebar, variant `inset`, 240 wide or folded to its 48 icon rail (the toggle or Cmd/Ctrl+B,
  remembered; folded by default under 1024 wide). The club switcher is on top, the account at the
  bottom, the pages in a Club and an Account group. The page sits in a rounded inset (radius 12,
  1 px border) under a 48 topbar with the toggle and a breadcrumb, except My club, whose map runs to
  the inset's top. On a phone either way up (`TAB_BAR_MEDIA`: under 640 wide, or a short window) there
  is no sidebar and no top bar: the bottom tab bar (My club, Roster, Stands, Harvests, More) and the
  More sheet with the other pages, the club, Theme and Sign out.
- **Page header:** 24 above, the title, one muted line (60ch at most), the actions right-aligned and
  bottom-aligned in their own column (one primary at most), a Separator, 16 to the content. Content is
  at most 1152 wide with 24 gutters (16 on a phone); a map page fills the inset.
- **Sign-in:** on a desktop, a 560 column with the form beside the sample club's map in its own inset;
  on a phone or tablet, the form alone in a Card on the page, no map band.
- **Site:** section 6.7 of the spec.

```
Admin, desktop (1280)                                Admin, phone (390)
+-------------------+-------------------------------+ +---------------------+
| [OR] Oak Ridge  ^v| [=] | Oak Ridge / Roster      | | the page, or the    |
| Club              |-------------------------------| | map to the top edge |
|  My club          |  Roster              [Invite] | |                     |
|  Roster  (accent) |  12 members, 2 admins         | |                     |
|  Stands and zones |  ---------------------------- | |                     |
|  Harvests         |  table                        | |                     |
|  Map packs        |                               | +---------------------+
| Account           |                               | | My club  Roster     |
|  Billing [Ending] |                               | | Stands Harvests More|
| [DM] Dale Morgan^v|                               | +---------------------+
+-------------------+-------------------------------+
```

## Principles

1. **The map is the page.** On the app's Map tab, the site hero and My club, the map runs edge to
   edge and the interface floats on it inside the coverage budget ("Map chrome" below).
2. **Hairlines separate; boxes are rare.** A Card holds a group that belongs together (a table, a
   plan); a page is never a grid of identical cards, and cards on a page have no shadow. Shadows are
   for things that float: the HUD, popovers, dialogs and sheets.
3. **Read out, do not decorate.** A value that matters is a tabular number in a labelled cell. Over a
   map the readout is one next time in the pill; the full cells are in its card or the side panel.
4. **A ring that tells the truth.** Solid `fresh` means the radio was heard just now. A broken `stale`
   ring means it was not, and the label says how long ago. An old position is never drawn as live.
5. **One orange thing per view:** the main action, you, or the selected stand.
6. **Small boxes, big targets.** Controls are drawn small (36 on a desktop) and every touch target is
   48. Icon buttons carry an accessible name and a tooltip; away from the map, controls carry a word.

## Map chrome

The field rules for every map. Sizes and looks of the pill, icon group, sheet and markers follow the redesign spec (sections 3 and 6.4 to 6.8; the map restyle is Phase 3); the behaviour, the coverage budgets and the shared geometry below stay.

The UI Director's review (owner-backed, 2026-11-28) found the map buried in chrome: on web My club at 500 px a title card, the sun strip and a two-row tray of labelled buttons covered about 65 to 70% of the map. These rules replace the earlier "one plate of labelled controls" and "strip on every map" rules, on the app and the web alike. Every number here is in `mapChrome` (`packages/design/src/mapChrome.ts`), and the web gets them as `--map-chrome-*` variables; nothing retypes them.

**Surfaces over a night map follow it.** On Night Scout and Red light every surface floating over the map (the pill and its conditions card, the icon group, the compass, the bottom sheet, Layers and Map data, a legend's head, and whatever they open) takes the style's theme whatever the page's or app's: Red light its reds (text and icons in red or amber only, its dividers dark red, nothing white or blue, Layers' thumbnails drawn in red light), Night Scout the dark theme's. Hybrid, Topo and Aerial keep the page's or app's theme. One function says which (`surfaceTheme` next to `stylePictures` in packages/design); the web sets it as the surfaces' `data-theme` (and the kit's `PortalTheme` for what they portal out), the app wraps them in `MapSurfaces` (a `ThemeOverride`), on iOS, Android and the web alike (UI Director's ruling, 2026-12-11). What sits beside and round the map follows it too (UI Director's review of #370, 2026-12-11): the desktop side panel (Today, Needs you, the club's places) beside My club's map, and on the web the whole shell round it while My club shows: the sidebar, the topbar (on the inset's fill, its divider the Today panel's `--border`, so the two read as one card), the inset's edge and corners and the phone tab bar (UI Director's review of #371, 2026-12-11), and the app's tab bar while the Map tab shows. The web does it in one place: My club calls `useShellMapSurface`, and the shell puts that theme as one `data-theme` (and `PortalTheme`, for what the shell opens) on its wrapper, so no part of the shell picks a theme of its own; every other page, Stands and zones' map included, keeps the page's. The app's Map tab gives the tab layout its theme with `usePublishTabBarMapSurface`; both read `surfaceTheme`. A field drawn under a night surface theme brings up iOS's dark keyboard (`Input`'s `keyboardAppearance` is the colour scheme of the theme it is drawn in, a `ThemeOverride`'s included); Android has no such setting. A tooltip is never a light slab over a night map: the theme's `tooltip` fill with its `onTooltip` words, daylight's ink inverted, the dark and red themes' raised fill. A search field's clear icon is the theme's second-line ink (packages/ui styles.css), and a field's caret and selection the theme's accent in the app, never the system's white or blue.

1. **Budget.** At rest, and while drawing or placing a stand, chrome may cover at most 25% of the map at 390 by 844 (the phone, and the web at 390 and 500 and on an upright iPhone SE at 375 by 667, and every phone on its side: iPhone 15 at 852 by 393 and Pro Max at 932 by 430, and the same two in Safari with its bars showing, 734 by 343 and 814 by 380, `PHONE_VIEWPORTS`, the shortest maps), and at most 15% at 1280. At 375 and narrower (the upright iPhone SE) it is 26% (coordinator, 2026-12-08): the edit pill's 48 px Cancel and Done set that floor. The web's shoot holds every one of those sizes to it. The map is the area between the status or app bar and the tab bar. Overlaps count once. `coveredFraction` and `measureCoverage` in the same file measure it from the overlay rects; each surface has an automated layout test that fails above budget, and every map PR reports the measured percentage.
2. **One top pill**, 36 tall on a desktop and 40 on touch (its hit area 48), radius full, on the HUD surface, 12 px from the edges. It shows the mesh status dot, the club name and the next time (`nextTimeReadout`, one formatter for the app and the web): "Sunset in 2h 14m" from three hours before sunset, "Sunset 4:34 PM" before that, or the overdue time while someone is checked in. Tapping it drops a card with Sunrise, Sunset, Overdue at, the mesh detail and a Party link. On the web the sheet's peek (phones) or the sidebar already names the club, so the web pill shows only the next time, about 200 px wide; its card runs to the icon stack's left (at most 480 px), as the app's does, so Layers and Find me stay in reach while it is open (a tap on the map or Esc closes it), in tabular figures, so no cell wraps on a 375 px phone. A desktop has no pill: the conditions are always in the side panel's Today section. The web has no wind or temperature (no forecast host in the CSP), so its card is Sunrise, Sunset and Overdue at.
3. **One right-edge icon group**: a vertical ButtonGroup on the HUD surface, cells 36 by 36 on a desktop and 40 wide by 48 tall on touch (so neighbouring hit areas never overlap), 1 px dividers, 12 px from the edge, each with an accessible name and a tooltip. On touch, Layers and Find me only; in the app Find me is **Reset the map** (owner, 2026-12-05): the same place and crosshair, and one tap turns the map north up and flat and centres it on you if the phone has a fix, else on the club's ground (`propertyBounds`), else on the area saved on the phone last, else where it is (`mapResetTarget` in `packages/shared/src/map/mapReset.ts`, offline); with no fix yet it still looks for you, as Find me did, and moves to you when one comes in. Under the group, `spacing.sm` below it, the app's **compass** (owner, 2026-12-05, redrawn the same day; `MapCompass`): one more cell of the icon group on its own (the group's width, edge, HUD surface, radius and shadow, one 48 px cell tall), always shown. On it a field compass's needle, its north half filled in `alert` (the north arrow's red) and its south half a muted outline, so north stands out by shape as well as colour (a red-light screen, colour-blind eyes), under an Archivo N at 13 px (`mapLabel`); N and needle turn together against the map's bearing as the fingers turn it, and stay inside the cell at every bearing (`mapChrome.compass`). Spoken "Compass" with which way the map faces ("Facing northeast, 40 degrees"), and a tap turns the map north up and flat. Lettered and two-toned, so it never reads as the pill's wind arrow or the scent cone. It is ours, not MapLibre's ornament (a fixed native image with no tokens, spoken name or 48 px target). Only the Map tab turns and tilts: every other app map is held north up and flat (`FLAT_NORTH_UP`), and the web's map (MapLibre GL JS drawing the ground under our SVG, `web/src/map/maplibre.ts`) is always north up and flat, so neither has a compass (the web's way back is Fit property). On the desktop, Layers, Zoom in, Zoom out and Fit property. Layers (the app's sheet, the web's popover, or a short sheet on an upright phone) is drawn from one catalog and one picker model (`MAP_LAYERS` and `layerPicker` in `packages/shared/src/map/mapLayers.ts`; docs/research/map-layers-2026-12-05.md), so the app and the web show the same groups, labels and Info words: the Basemap group's Hybrid, Aerial and Topo as 72 by 48 still renders of their styles in the map's theme (bundled, so they show with no signal: `basemapThumbName`, made by `web/scripts/basemap-thumbs.ts` with headless Chromium; Topo's is Night Scout in the dark theme, all are red light's reds in red light). Hybrid is the default: the USGS aerial with a subtle hillshade, water, roads, trails and names (the shared style catalog, `buildMapStyle` in `packages/shared/src/map/mapStyle.ts`, one JSON for the app and the web), then Recent (the last three overlays turned on, 48 px chips) and Reset to default, then the Hunting (Public land, Roads and trails, Water), Terrain (Contours, Hillshade), Weather and Club groups' rows (at least 48 tall: icon, then the label at 16 with the row's whole width, so a long one such as "Wind and your scent" stays on one line, over a second line of the Offline or Needs signal badge beside the source line at 13 muted, wrapping under it at large text; Info as its own 48 px target, and the Switch; the whole row toggles). An overlay that is on and offers it (club zones and the raster overlays: hillshade starts Low, contours and public land Medium) shows Low, Medium and Full (35, 65, 100%) under its row; stands and people are always drawn whole. A layer with a legend (public land) adds a Legend ghost button (48 tall) beside its opacity, which puts its legend chip back on the map and closes Layers. The overlays are drawn into the same style, under the club's zones, the property line, stands, names and hunters (`mapDraws`, one order for the app and the web). Hillshade and water are cached, so a phone download saves them with the basemap while they are on; the contours and public land are archives of ours on the tile host, so with no signal they say Needs signal on the phone and are never saved with a download (a club map pack carries its own extract of each). Public land is USGS PAD-US 4.1 as our own vector tiles: the fee lands from the official state downloads, tiled by GDAL and tippecanoe into one PMTiles archive on the tile host like the contours (`PUBLIC_LAND` in `packages/shared/src/map/publicLand.ts`, the Public land workflow; the live ArcGIS export failed CORS in Chromium), and drawn by the style on the web and in the app alike (`PUBLIC_LAND_LAYERS`, `PUBLIC_LAND_COLOR` by PAD-US manager type): each fee parcel filled at 60% with a 2 px edge in one of six manager classes (Federal; State or territory; County, city or district; Tribal; Conservation group or private; Joint, other or unknown), their colours the `publicLand` tokens in packages/design, every two at least 15 apart (CIEDE2000) for normal, deutan, protan and tritan vision and none near blaze, the zone violet or the shared pink. It is drawn lowest of the overlays, so the shading, water, contours and roads read over it; its Info says the access categories are approximate, many local parks are unreviewed and the shading does not mean you may hunt there (check the managing agency's rules), and nothing anywhere words it as a right to hunt. While it is on, its legend chip sits bottom left, `mapChrome.legend.gap` over the footer line (riding it, and beside a side sheet with it), never on the scale bar or the credit. Its head (the folded line, and the opened legend's name and note) carries the safety line, so it is not left to a halo: it sits on the HUD (`mapChrome.legend.head`: the HUD surface, the theme's plate at HUD_ALPHA, `head.pad` 8 px in at each side) in the theme's text at 13 px, so "Not a right to hunt" reads at 4.5:1 or better over Topo paper and the aerial's darks in both themes (UAT 2026-12-05; contrast test in packages/design); the stops stay 13 px on the map halo. It first shows folded: one line `legend.line` (24) px drawn and a 48 px target, the classes as a strip of 10 px swatches, "Public land", "Not a right to hunt" (kept in words, not behind an Info icon: it is the line that matters, and a second target would crowd it) and a chevron; a tap opens it. Open, it is at most 232 wide: the name and note (a tap folds it) beside a 48 px X (a 32 px HUD circle), then each class as a 12 px swatch, edged in the map text colour, beside its name, the list scrolling past 140 px. Its words name every colour, so colour is never the only cue. Folded, it keeps the Map tab within the chrome budget with public land on (web shoot `my-club-public-land`, app shot `public-land`); open, it is reported. It fades with the chrome; the X hides it until its Legend button (which shows it open), or the layer is turned off and on again. The app and the web draw it the same, from `mapLegends`. At most four drawn overlays are on at once (`OVERLAY_LIMIT`): turning on another asks which one to turn off ("Turn one off", a 48 px row each, or Keep as is). MapLibre asks for and retries tiles itself on both. A layer the web cannot draw (hunters, wind and your scent) is greyed there with "Available in the app", never hidden. Info opens a page with what the layer shows, why it matters, its source, data date, accuracy, whether it works offline and its credit. Fit property follows, then a Map data line of the layers that are on: their short credit on one line and Show full credits (48 px) for the whole credit under it (`MAP_DATA_WORDS`; Hybrid's ran to nine lines); the map's footer credits only those layers (public land adds "USGS PAD-US"); the phone's one footer line takes each source's shortest credit (`footerCredit`: Hybrid reads "USGS, © OpenMapTiles © OSM contributors", as OpenMapTiles' CC-BY terms ask; Topo and Night Scout "© OpenMapTiles © OSM contributors"), on an 18 px line (`mapChrome.footer`, the 13/16 detail text) with the credit 8 px clear of the scale's backing, so the Map tab keeps its 25% budget; Tilezen and OpenFreeMap are one tap away under Map data. The basemaps' Offline or Needs signal under each thumbnail is the rows' badge. Offline means it works with no signal on this phone (drawn on the phone, or saved there); Needs signal shows only while the phone has no signal (the tile host does not answer, `checkTileHost` and `useTileHost`), on a layer it has not saved; with signal, or before the first answer, such a layer has no badge (`layerBadge`; Design audit 2026-12-12: it showed on 4 of 5 basemaps online). On the web the popover is 360 wide (so "Club zones" and "Your club or party" stay on one line) and as tall as its rows up to three quarters of the window, scrolling inside; on an upright phone the sheet (and the app's) is always 88% tall, so a layer's Info and Back never change its height, and its title and Close stay at the top while the rows scroll. Closed by a tap, Layers gives focus back to its button quietly (`focusQuietly` in packages/ui `lib/focus.ts`): the button is marked `QUIET_FOCUS` (`data-quiet-focus`) until it loses focus or a key is pressed, and the shared focus ring and every tooltip trigger skip it (`SHOWN_FOCUS`), because WebKit still matches `:focus-visible` after `focusVisible: false` (UAT 2026-12-05, iPhone 15). So a tap close leaves no ring and no tooltip; keyboard focus shows both. A tooltip opens on hover only for a mouse, on a device whose pointer hovers (`HOVER_POINTER_MEDIA`, `(hover: hover) and (pointer: fine)`), and never after a touch until a mouse really moves (`hoverOpens` in packages/ui `lib/hover.ts`): WebKit keeps a hover where a finger lifted and sends the button under it a still mouse move when the sheet over it goes (UAT 2026-12-06, the "Layers" tooltip 3 s after Close). Every modal (Sheet, Dialog, Popover) opens with focus on the element marked `INITIAL_FOCUS` (`data-initial-focus`, a heading with `tabIndex={-1}`) if it has one, scrolled to its top, so a tall sheet opens at its top (the Club QR sheet on the club's name, not Print); else on its first control, moved to the chosen radio of a group (`focusChosenRadio`). The popover opens beside the stack, never over it or Find me, with focus on the chosen basemap, and a map tap or Esc closes it. The choices are kept per device: in the app's database and the browser's `hcm-layers` (which took over the basemap-only `hcm-basemap`), so a map opens as it was left, offline too. Touch zooms with the fingers, so it needs no buttons: a pinch anywhere on the map (on a stand or a corner too) zooms about the fingers' midpoint, a double tap on the ground zooms in a level (not while taps draw), and the whole map takes every finger (`touch-action: none`), so the page itself never zooms. Every zoom stops at the basemap's range (`VIEW_ZOOM`).
4. **One bottom sheet with detents** on phones: peek, half and full (50% and 88% of the map). The peek is per surface (`sheet.peekBySurface`): 64 px on the web (the grabber and one summary line); 104 px in the app (the 48 px grabber zone with one status line, over a 56 px row of Check In or Check Out and a 56 by 56 Ask for a Hand). On a short window (a phone on its side: under 1024 wide and under 480 tall, `isShortWindow` in the app and `SHORT_MEDIA` on the web, one rule) the web's peek is shorter, from the same constant (`sheetPeek(surface, true)`): 48 px, just the grabber zone with its one line in it. The app keeps its 104 px there, the status line over Check In and Ask for a Hand: its peek is the 360 px side sheet, under a tenth of the map, and a 360 px row has no room for the status beside both buttons (Check In's word broke letter by letter). Every target stays 48 px or more, and no button's word wraps. In the app the tab bar is one tap target tall there (`MOBILE_TAB_BAR_HEIGHT.short`, 48 px over the safe area, each word beside its icon, as iOS does on its side); the web's tab bar is 56 at every size (redesign spec 6.2). In the app, half holds Change spot, Log a harvest and the nearest stand, and full adds everyone out; Check In is a screen the sheet opens, not a tab. The grabber zone is 48 px; a drag snaps to the nearest detent, and a flick faster than 0.5 px per ms moves one detent its way. On the web at phone widths the My club side panel is this sheet; the desktop keeps the side panel. The web's peek leads with what the admin acts on ("Overdue at 5:06 PM" and a "3 need you" chip that opens the list); counts are in the body. The "3 need you" chip opens the sheet to half, scrolled so Needs you is at its top. At full the sheet covers the map and the pill, the stack and the footer hide: only peek and half show map chrome. On the web the full sheet's header is just the grabber and a Show less button (the peek already names the club, so the sheet never repeats it; the app, with no app bar over its map, keeps the club's name there), and Show less lowers it to half on the app and the web alike. Raised from its peek while editing, the sheet opens at the top of the editor's fields (a stand's name and type first). Mouse, touch and pen drag it alike.

   **On a short window the sheet is a side sheet** (`sheet.side`, laid out by `sheetLayout`, one rule for the app and the web). A full-width peek took a fifth of so short a map (the web's My club was at 30.9% in Safari on an iPhone 15 on its side), so the sheet docks to the map's bottom left, 360 px wide (inside the safe area in the app, beside the notch), and the map stays open beside it: the peek takes under a tenth of the map. It rises to three quarters of the map's height at half (half of so short a map showed two rows) and, at full, to its whole height, where it stands beside the map rather than over it, so the stack and the footer stay and the pill moves beside it once the sheet reaches it. The footer line sits on the map's bottom beside the sheet instead of riding it. Check In, Ask for a Hand (app) and the peek's line, the chip and Show more (web) stay in the peek, every target 48 px or more. At every detent the plan's fit and the cross keep to the open map beside it (`openMapInsets`: the pill, never wider than the sheet's column, sits over the column), so the open map is the map's whole height, and raising the sheet never moves the map. On any window the map keeps its view when the sheet rises: only the map's size, what it draws or Fit property refits it. Layers there is a popover beside the stack that scrolls within the short map, so it never covers the stack or the sheet.
5. **Auto-hide.** Panning, zooming or rotating fades the pill, the stack and the footer to nothing (opacity 0, not a dim) over 150 ms; they come back 1.5 s after the last move, or on a map tap. The app's compass stays (it is what shows the turn), hiding only under a full sheet. The sheet's peek never hides. The chrome stays pinned during an active alert, while the mesh is quiet, and from 30 minutes before an overdue time. Under reduced motion it is instant.
6. **One footer line**: the scale bar and the attribution on one line at the bottom left, 8 px clear of the sheet's top, moving with the sheet (beside a side sheet, on the map's bottom to its right). Nothing covers the attribution. The scale bar and its length sit on a translucent backing (`mapChrome.scale.backing`, 4 px round them on a small radius), so they read where place labels run under them. The backing, the bar, its length and the credit draw in the map style's picture (`stylePictures` in packages/design: its halo at `MAP_BACKING_ALPHA`), never the app's theme, on the app and the web alike: Hybrid, Aerial and Night Scout on a dark backing and halo under light words, Topo's paper on a light one under dark words, Red light in its reds (UI Director's review of #367, 2026-12-11: in daylight the web drew the dark styles' scale on a light plate with white halos). The bar takes the longest 1-2-5 step that fits (`SCALE_STEPS_FEET`, 50 ft to 5,000 mi, so the whole world in view still has one), never under `SCALE_BAR_MIN_SHARE` (40%) of its room; the credit keeps `mapChrome.footer.gap` (8 px) clear of it and never wraps: the whole credit, else the short one, else "©" and its info button (a 48 px target), on one line (`fitCredit`; UI Director's review, 2026-12-10). The map key is a folded "Map key" line in the sheet or panel, never on the map.
7. **Editing is its own mode.** The header row of the side panel's (or sheet's) Stands and zones section has one "+ Add" menu: Add stand, Add zone and Add property; never on the map. While drawing, the stack hides, the pill becomes one line ("Drawing property" with Done and Cancel) and may run the map's width, the editor's fields are in the sheet or the panel, and the draw bar fits the same budget. Every draw tool shows its short name under its icon (`DRAW_TOOL_SHORT`, `mapChrome.drawTool`) on the web as in the app, so a tablet with no hover still names it, and the pill's Cancel and Done are words (owner, 2026-12-08: the icons alone were not understood); on the web the bar is its count line over its tools, the editors' own peek (`sheetPeek('webEditor')`, 96 px): the count line holds just its one label line, under the grabber, with Show more in its own column beside the bar, so drawing keeps an upright iPhone SE (375 by 667) within its budget (it was 25.7% with a 36 px count line; with the 48 px Cancel and Done it is 25.4%, inside the SE's 26%). The Map tab opens on the property the same way, fitted to the open map (Fit property's padding), and fits it again only when the map's size or the property changes. Each editor opens with the property (a saved zone's editor: the zone itself) filling the open map (`openMapInsets`, shared with the app's Fit property: above a bottom sheet, beside a side sheet, a corner's 48 px target clear of every edge), and the cross where Add corner and Put at the cross put things is the middle of that open map, not of the whole map under the sheet. Every editor opens with the sheet at its peek, the stand editor too: placing comes first, so the cross keeps the map, and the peek's draw bar holds what to do next and Put at the cross (48 px). A stand's name and type are a Show more away, and Done raises them if the name is missing. Opened at half, the stand editor covered 55 to 58% of the map on every phone, upright or on its side, with the cross under the sheet on a phone on its side; at its peek it is 11 to 19%, within the 25% budget, so it needs no budget of its own. With the fields shown (half) the side sheet keeps the cross and the stand in the open map beside it (33% on an iPhone 15 in Safari on its side; reported, not budgeted, like any raised sheet). The app has the same editor for club admins (the Club tab's Edit club map: the property line, stands and zones, each stand placed, moved, renamed or deleted and each zone added, redrawn, renamed or deleted, a delete after a confirm step that leads the raised sheet, so at half it is in view above the how-to), with the same tools, words and rules from `@huntclub/shared` (`draw.ts`, `standDraft.ts`, `zoneDraft.ts`, `EDIT_MENU`, `DELETE_CONFIRM`) and the same sheet (`sheetLayout`); its peek holds the one Add button (spoken "Add or edit on the map"), which raises the sheet to the menu and the club's properties and zones, and at rest a zone's name on the map opens it too. A corner's dot, the dashed open line and the cross are `mapChrome.draw` on both. Every member's Map tab draws the club's property line (`boundary`) and its zones (`zoneOutline`: a 2 px dashed line in the zone colour over a light halo, with a 12% wash, the web plan's outline too) read only, from the phone, offline.
8. **Stand labels.** Below zoom 13 (a club's whole ground framed on a phone or the clubhouse board is zoom 13.5 to 14.5, and names show there), or where two labels would overlap, stands are icons only; the name shows on a tap or once zoomed in. A label is at most 140 by 32 px: no box, 13 px semibold text on a 3 px halo in the map style's picture (`stylePictures`, never the page or app theme: light on dark on Hybrid, Aerial and Night Scout, dark on light on Topo's paper, Red light in its reds; a closed stand's name in its quieter `quiet` ink), the stand's plate in the style's theme, 6 px from a 28 px stand marker (hunters 32) whose tap target stays 48 px (`mapChrome.labels`), on the marker's left where the right would cross the map's edge. A zone's name is drawn the same way (13 px medium on the same halo, shown from the same zoom 13), letter-spaced 0.06 em so it reads as a place over the ground (`labels.zone.letterSpacing`; the one letter-spaced text in the product, and mixed case). It sits just inside its north edge; where it would cover a stand or a stand's name it moves up or down by at most 48 px, else it hides (`placeZoneLabels`), so a tap there always lands on the stand. Names give way to the sheet: a stand's name goes on the side clear of the sheet and its footer line's row (`sheetCovers`, the rects `openMapInsets` keeps clear), else it hides; a zone's name moves or hides; a hunter whose marker is on the sheet keeps the ring but not the plate (`plateClear`). The app and the web place every name with one shared rule (`placeMapLabels`, over `standLabelLayout`, `visibleLabels` and `placeZoneLabels`). Where stands' 48 px targets overlap (a low zoom, or stands a few metres apart), no stand hides another: a tap on any of them asks "Which stand?" and lists them all, one 48 px row each, and a row opens that stand (`standGroups`, `STAND_PICKER`; a sheet in the app, a plate beside the stand on the web). On the web, Enter, Space or a screen reader opens the named stand at once.
9. **The web at phone widths.** The My club map fills the viewport from the top edge to the tab bar (no app bar; the shell's `--shell-view-height`, web/src/shell/layout.ts). The panel is the sheet, never a page that scrolls under the map.
10. **The property line on Topo.** On a light basemap the line is wider and solid white over a dark halo, with a 2 px inner line (`boundary.onLight`), so it reads on paper.
11. **Moving a stand.** A club admin holds a stand (`STAND_HOLD_MS`, 500 ms, without moving past `TAP_SLOP`) or right-clicks it on the web: it lifts (ringed and larger, `mapChrome.markers.lifted`), a drag and let go puts it down and saves (offline in the app) with Undo, and let go in place, or the screen reader's hold action, opens Move, Edit and Delete (`standMove.ts` in `@huntclub/shared`; the app's club map editor and web My club).

## The one memorable element

The freshness ring with its label: "Creek Stand / Dale B., 2 min ago". It is the only thing here that no other hunting app has, because none of them hears from people by radio. It is on the map, in the admin's "Out now" list, in the roster table and in the site's legend, always drawn the same way.

## What it draws from the research

| Finding | Where it shows |
|---|---|
| The genre is a full-screen map, floating controls and a bottom sheet | Every map screen |
| Charcoal and orange is the genre's uniform, not onX's own | Kept, with our orange and near-black text on it |
| Readouts in hairline-divided cells (Gaia, Garmin, BaseMap) | The conditions card under the top pill, and the side panel |
| Layers as a sheet: basemap thumbnails, then grouped rows with Info, from one layer catalog | Phone and web, layers open |
| A right-edge stack of map controls | Layers and Find me (Reset the map in the app; plus split zoom on desktop), one icon each, and the app's compass cell under it |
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
| Round floating buttons | One joined icon group on the right edge, each cell with a name and tooltip, 48 tall on touch |
| Teardrop pins | Hunters are circles, stands are rounded squares, each with a label on a halo |
| Photo avatars with a decorative ring | Initials, and the ring states how fresh the position is |
| White sheets over the map | Dark sheets by default; white only in the daylight theme |
| Parcel lines, owner names, agency tints | One line: the club's own, `map-line` over a dark casing. Club zones dashed in their own violet |
| Atlas Grotesk; condensed capitals for posters | Archivo at normal width; mixed case; tabular figures for numbers |
| Charcoal with contour-line texture | No texture anywhere |
| Phones cropped in circles; a sale strip | The hero is the map at full width with live markers on it |
| Wind as a dial and a calendar of good and bad days | Wind as a readout and a scent cone from your own dot |
| An SOS add-on, sold in the tools sheet | Ask for a Hand: gold, a hand, "Pings club members". No red, no siren, no "SOS" |

## Hard rules, checked

- Archivo only (`packages/design/fonts/Archivo-Latin.woff2`), normal width, 400/500/600 (the wordmark 800).
- No wave, arc, signal bar or antenna icon anywhere (docs/ART_DIRECTION.md, the trademark
  guardrail): a radio's link is Link2 or Unlink, a scan Search or the bare Bluetooth rune. ESLint
  rejects importing one from lucide in every React workspace (`scripts/lint/bannedIcons.cjs`, the one
  list).
- Theme tokens only: no colour literal in any source (`packages/ui/src/__tests__/tokens-only.test.ts`
  for the kit); Tailwind's own palette, sizes, radii and shadows are cleared in theme.css.
- Body text 16 px or more; nothing anywhere under 13 px.
- Every touch target is 48 x 48; a default desktop Button is 36 (measured by `web/scripts/shoot.ts`).
- Map chrome stays inside the coverage budget: 25% of the map on phones (26% at 375 and narrower), 15% at 1280, measured.
- Sunrise and sunset only. "Sunset in 2h 14m" and "5:08 pm, sunset plus 30 minutes" are the only
  derived times. No legal shooting hours, no first or last light.
- Ask for a Hand is `warning` on a `warning-tint` wash with a hand icon, names who it pings and opens a
  sheet with hold-to-send. Never red, never a siren or flashing, never "Emergency" or "SOS", never
  styled or worded like a 911 call.
- iOS and Android get the same components, names and sizes (the app's hand-port of `packages/ui`;
  `app/src/theme/__tests__/uiParity.test.tsx` holds the tokens equal and `uiParity.kit.test.tsx` the
  components' measures).
- Dark first. Daylight is white on a faint grey-green page, not cream.
- Location: "Nobody can see you yet" until check-in.

## Self-critique against the generic tells

- The SaaS card kit is the nearest risk of shadcn. What keeps it off: the map is most screens'
  background; cards only group what belongs together; one radius per job (6 for controls, 8 for cards
  and popovers, 12 for the admin inset, sheets and dialogs, round for people and the pill); shadows
  only on floating things; no gradient washes.
- Near-black with one bright accent: the dark is only the chrome over aerial green and tan, four
  meaning colours have fixed jobs, and daylight is a full second look.
- Template chrome: no eyebrow labels, no capitals-only labels, no arrows on links, no monospace.
- Numbered markers only for a real sequence (the site's three steps).

## Mockup files

`docs/design/mockups/*.html` (open in a browser, no build) and their screenshots in
`docs/design/mockups/shots/`. Screenshots of the built product per phase are in `docs/redesign/`
(`shadcn-1a`, `shadcn-1b`, ...). The earlier map-first mockups are on the `design-map-first` branch.

## Tokens in code

- `packages/design/src/theme.ts`: every colour and effect, both themes. `packages/design/src/ui.ts`:
  the shadcn variable for each token (`UI_COLOR_VARIABLES`), radii, the type scale, control sizes,
  the touch and shell media queries and the `touch:` and `docked:` variants. It is the one source for
  the web and the app; nothing retypes a value.
- `npm run theme -w @huntclub/ui` writes `packages/ui/src/theme.css` and `styles.css` from it (a test
  fails while they are out of date). The app reads `uiThemes` (touch sizes).
- Tailwind classes are the tokens: `bg-card`, `text-muted-foreground`, `text-page-title`,
  `h-control`, `size-hit`, `rounded-xl`, `shadow-md`; `touch:` is touch sizing (under 1024 wide or a
  coarse pointer), `docked:` is the sidebar layout, and `hit` adds the 48 hit area on a coarse pointer.
- The map's geometry and budgets (`mapChrome`, `coveredFraction`, `placeMapLabels`, `sheetLayout`,
  `openMapInsets`, `standGroups`) are in `packages/design/src/mapChrome.ts`, shared by the app and
  the web.
- Every admin page is on the kit (Phase 3, 2026-12-03): the old stylesheet is gone from the web,
  whose `theme/global.ts` is only the font face and token variables in the `base` layer. Lists are
  the kit's DataTable (TanStack Table), stacked rows on a phone. Nothing uses a `legacy` cascade
  layer any more; it is gone from the layer order.
- Every app screen is on the app's kit (`app/src/ui`) and its tokens (`useUiTheme()`,
  `makeUiStyles`, `uiText`; UI review 2026-12-03, MF4): the old `makeStyles`, `textStyles`,
  `radii` and `theme` exports are deleted from `app/src/theme` (makeUiStyles memoises per
  UiTheme itself), and `__tests__/no-hardcoded-colors.test.ts` keeps them out of all of `app/src`. The one tap minimum is `sizes.minTapTarget` (the web's `--ui-hit`).

Related: [Art direction for brand and site artwork](ART_DIRECTION.md)
