# Map usability audit, 2026-12-08

Trigger: owner TestFlight report (two iPhone screenshots of the app's "Drawing property line"
editor). Four complaints:

1. The editor opened zoomed out over the central US.
2. "I can't center myself on these maps."
3. "I don't know what the buttons mean" (six icon-only draw tools).
4. "Dots are not centered on crosshairs": a new corner's orange dot sat up and slightly left of
   the white cross.

This audit covers every map in the app, and the web admin's club map where it shares code.

## Maps audited

| Map | Where | Interactive | First camera before | Find me before | Unlabelled icons before |
|---|---|---|---|---|---|
| Map tab | `app/src/map/MapScreen.tsx` | Yes | You, else ground, else saved area, else **whole US** | Yes, as "Reset the map" (icon only) | Layers, Reset, Fit property, Search (icons only) |
| Club map editor, at rest | `app/src/club/edit/ClubMapEditor.tsx` | Yes | Ground, else you, else saved area, else **whole US** | Yes (icon only) | Same icon group |
| Club map editor, drawing a line or an area, placing a stand | same | Yes | (as at rest) | **No**: the icon group is hidden while editing | **Six draw tools icon only** |
| Draw a shape in a direct message | `app/src/chat/ShareShapeScreen.tsx` | Yes | **Whole US**, then a fly to you | **No** (only "Use my location" for a pin) | Same six draw tools |
| Chat and Check In map strip | `app/src/map/components/MapStrip.tsx` | No (tap opens the Map tab) | Hunters framed, else **whole US** | n/a | Hunters drawn as rings with no names in the chat strip |
| Clubhouse board | `app/src/board/components/BoardMap.tsx` | Display only (frames everyone itself) | Everyone framed, else **whole US** | n/a (the board is at the clubhouse) | None |
| Web admin club map | `web/src/map/ClubMap.tsx` | Yes | Ground, else **lower 48** (then Find your land) | Yes ("Find me", hard-coded string) | Web cells have tooltips and spoken names |

## Findings and fixes

### 1. First camera: never the whole US

One rule for every map, pure and offline, in `packages/shared/src/map/mapOpening.ts`
(`mapOpening`, extending `mapReset.ts`'s `mapResetTarget`):

1. the club's ground (property line, else areas and stands, else the club pack's box), or you
   first on the Map tab (`first: 'you'`, as its reset goes);
2. you, when location is already allowed and the phone has a fix (it never asks just to open);
3. where the phone last had a fix (`lastKnownPlace`, rounded to about 1 km, one value in SQLite
   `app_state`, never sent anywhere or logged; the spec's "last-known positions only");
4. the area downloaded last;
5. the phone's (or browser's) time-zone region, a few states across (`MAP_REGIONS`; central
   for a zone outside the US). Never the whole country.

`initialViewOf` and `moveCameraTo` (`app/src/map/resetCamera.ts`) turn every kind into a camera.
`useMapOpening` feeds it in the app; `CONTINENTAL_US_VIEW` is gone. The web's `DEFAULT_VIEW`
is the same regional default. Applied to: Map tab, club map editor, shared-shape drawing,
map strip, clubhouse board, web club map.

In the club map editor, starting to draw or place with only the region to go on looks for the
admin once (the system's location prompt the first time) and flies there unless they have
moved the map by hand.

### 2. Find me on every interactive map

- The Map tab and the editor's reset is now named and shown as **Find me** (its job: centre on
  you, else the ground; north up and flat). One shared name, `APP_LABELS.findMe`, used by the
  web too.
- `app/src/map/components/FindMeControl.tsx` (shared component, same cell as the icon group)
  is on the editor while drawing or placing and on the shared-shape drawing map.
- Permission: it calls `useYourLocation().locate`, which explains and asks the first time,
  offers Settings when location is refused or off, and says when no fix came in time, the
  same on iOS and Android. A refusal leaves the map where it is. GPS needs no signal, so it
  works offline.
- Not added to the map strip (not interactive: a tap opens the Map tab) or the board (frames
  everyone itself; the board sits at the clubhouse).

### 3. Labels on map icons

- The six draw tools show their names under their 48 px buttons in 13 px Archivo
  (`DRAW_TOOL_SHORT` in `packages/shared/src/map/draw.ts`, `editCopy.moveToCrossShort`): Add corner,
  Move corner, Undo, Remove corner, Move shape, Close shape. Each is the start of the name said
  aloud, so what is seen is what is said. Columns are 56 px (`mapChrome.drawTool.width`):
  six fit across a 375 pt phone, hit areas never overlap.
- The right-edge icon group shows each cell's short name (Layers, Find me, Property, Search)
  under its icon (`CONTROL_SHORT_LABELS`, cells 52 px wide, `mapChrome.iconGroup.labelledWidth`).
  The compass keeps its square dial, centred under the group.
- Put at the cross and Use my location show their words beside the icon.
- The chat strip's hunters now carry their names, placed by the shared label rule.

### 4. Dot not on the cross

Two causes, both fixed at the source:

1. **The reported camera centre was the padded centre.** MapLibre keeps the padding of the
   last fit (fitting the club ground into the open map, clear of the header pill and the sheet)
   and then reports `center` as the middle of that padded space, on iOS (MLNMapView
   `centerCoordinate`) and Android (`CameraPosition.target`) alike. Our pure maths
   (`screenPoint`, `groundPoint`, so the cross's ground needs no native call) measure from the
   middle of the whole view. The open map's insets are not symmetric (the bottom inset is the
   larger of the sheet and the footer), so a corner added at the cross landed a few points off
   it. `cameraViewOf` (`app/src/map/geo.ts`) now takes the centre from the event's `bounds` (the
   whole view on both platforms) via `viewMiddleOf`, falling back to `center` only when the map
   is tilted or the box crosses the antimeridian. This also corrects label placement on the Map
   tab after a fit.
2. **The dot was a native marker view.** On iOS a corner dot drawn as a React Native view inside
   a MapLibre `Marker` sat about 6 pt above its point, while the line through it was right
   (visible in the owner's screenshot). The dots are now a MapLibre circle layer
   (`CornerDots` in `app/src/club/edit/EditLayers.tsx`) from the same coordinates and projection
   as the line; the markers remain only as invisible 48 px tap and drag targets with their
   spoken names.

Unit tests: `app/src/club/edit/__tests__/openMap.test.ts` (the cross is the middle of the padded
open map, a corner added at the cross is drawn on it, a camera fitted with padding still reads
as the whole view, a rotated view's box gives its middle, fallbacks).

## Device checks needed (not possible in CI)

- iOS and Android: open the club map editor on a club with a property line, pan, Add corner:
  the dot, the line's corner and the cross coincide, at the peek and half sheet, portrait and
  landscape, and on a tablet with the side sheet.
- Drag a corner: the invisible tap target still sits on the dot (if iOS markers are still about
  6 pt off, the 48 px target still covers the dot, but report it).
- Find me with location refused, never asked, and off in system settings, on both platforms; and
  in airplane mode.
- A fresh install with no fix: the maps open on the time-zone region, then move to the first fix.
- Draw bar at the largest system text size: labels wrap to two lines inside their columns.

## Follow-ups (not done here)

- Web admin: hides its map controls (Find me included) while editing; consider keeping Find me
  while drawing, as the app now does. Its draw bar is icon only with tooltips; desktop hover
  covers it, touch tablets do not.
- The map strip and the board still frame with the native `bounds` prop; they have no cross, so
  the padded-centre issue does not affect them.
- If iOS markers prove offset on device, move the stand markers the same way (a symbol layer).
