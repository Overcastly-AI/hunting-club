# Map layers upgrade: UI Director brief (2026-12-05)

This is the coordinator's summary of the UI Director's email "Hunt Club Mesh UI feedback — 2026-12-05 — Map layers upgrade" (Gmail thread 1a24676441bc626b). The director audited main at 6d13ff0. The owner's request, 2026-12-05: "I also want better map layers. OnX map layers are significantly better."

The bar is onX Hunt Premium, judged on a phone screen in sun. The CLAUDE.md rules win wherever they conflict with this brief: theme tokens, Archivo, 48px taps, 13px map text, 16px body, iOS and Android parity, offline-first, free users never call our backend, DRY, and asking before adding a dependency.

## Verdict
- **What we have:** two raster basemaps from one free USGS host, and a "Hybrid" that is really Topo at 45% over Aerial.
- **What we lack:** parcels, public land, contours, hillshade, water and roads overlays, opacity, a legend, per-layer info and layer memory.
- **Imagery:** USGS cached imagery stops at tile z16, about 2.4 m/px, and z17 returns 404. onX shows 30–50 cm.
- **Priority:** imagery, ownership and public land matter more than polishing the picker. The picker redesign comes second.

## What ships today
- **Basemaps.** Defined in `packages/shared/src/tiles/maps.ts`:
  - Aerial is `USGSImageryOnly`.
  - Topo is `USGSTopo`.
  - Both come from basemap.nationalmap.gov at tile z0–16.
  - Hybrid exists in the app only (`opacity.hybridTopo`). The web has no Hybrid.
- **Overlays.** None of these are map data:
  - The app has 4 switches: Stands, Club areas, Hunters checked in, Wind and your scent.
  - The web has 2.
  - App layer state lasts only while the app is open (`layers.ts`). The web remembers only the basemap (`hcm-basemap`).
- **Pickers.**
  - App: `LayersSheet.tsx`, whose thumbnails are drawn SVG swatches (`BasemapThumb.tsx`).
  - Web: `LayersPanel` in `web/src/map/ClubMap.tsx`.
  - The two pickers share no layer catalog.
- **Engines.**
  - App: @maplibre/maplibre-react-native ^11.5.1.
  - Web: not MapLibre. It is a custom `<img>` tile and SVG renderer (`web/src/map/plan.ts`, `basemap.ts`).
- **Offline.**
  - The phone uses MapLibre OfflineManager, with one pack per basemap (`DOWNLOAD_LIMITS`).
  - The club pack Lambda (`packages/api/src/mapPackBuilder.ts`) writes one JPEG PMTiles for one basemap.
  - Overlays are never packed.
- **CSP.** Set in `infra/src/security-headers.ts`. `img-src` allows only 'self', data: and basemap.nationalmap.gov. Every new tile host on the web needs a new img-src origin.
- **Stale docs.** The DESIGN.md lines about the Layers sheet and popover go stale with this work. Update them.

## Gap list vs onX
Must Fix:
- **M1:** imagery dies at 2.4 m/px.
- **M2:** no neighbour parcels or owner names.
- **M3:** no agency-coloured public land.
- **M4:** no contours or hillshade.
- **M5:** the picker has no groups, memory, info, legend or opacity.
- **M6:** web and app differ (parity).
- **M7:** packs hold one basemap and no overlays.

Should Fix:
- **S1:** water and roads/trails overlays.
- **S2:** a real Hybrid.
- **S3:** layer choices remembered, plus a club default.
- **S4:** real thumbnails.
- **S5:** slope angle.
- **S6:** data vintage in Info.

Nice to have:
- **N1:** land cover.
- **N2:** wind arrows.
- **N3:** burns, CWD zones and GMUs.
- **N4:** recent imagery.
- **N5:** 3D terrain.
- **N6:** layer search.

## Layer set, V1
1. **Crisper Aerial (M1).** NAIP at 0.6 m via the USGSNAIPImagery ImageServer. It is a dynamic export taking about 13 s per tile, so it is unusable live. Two routes, owner decision D1:
   - Bake z17–18 into the club PMTiles. This needs fan-out.
   - Build from the AWS open data `s3://naip-visualization`.

   Rejected: Esri, Google and Mapbox (their offline terms).
2. **Topo.** Keep USGSTopo.
3. **Hillshade and contours (M4, S2).**
   - Hillshade: `USGSShadedReliefOnly` on basemap.nationalmap.gov, the same host, so no CSP change. Draw it at 20–30%.
   - Contours: `carto.nationalmap.gov/arcgis/rest/services/contours/MapServer/export`. A dynamic transparent PNG. This is a new web origin. The app uses a raster source with `{bbox-epsg-3857}`, which is unconfirmed on RN 11.5.
4. **Hybrid done right.** Aerial, plus Hillshade at 20%, plus Contours, plus roads/trails labels. It is a preset in the catalog, not a source. The web gets Hybrid too.
5. **Water.** `USGSHydroCached` on basemap.nationalmap.gov, a transparent PNG, z0–16.
6. **Roads and trails.** The USGS Transportation MapServer export on carto.nationalmap.gov. USFS MVUM later, pack-only.
7. **Public land (M3).** The PAD-US export, `edits.nationalmap.gov/arcgis/rest/services/PAD-US/PAD_US/MapServer/export`. Label it "Public land (USGS PAD-US)". Never imply a legal right to hunt.
8. **Parcels and owners (M2).** Owner decision D2:
   - free state datasets;
   - a Regrid licence;
   - or lines without owners.

   Club feature only. Delivered as gzipped GeoJSON clipped to the club bounds: a GeoJSONSource in the app, SVG on the web.

Also in V1: remembered layer choices, real thumbnails and an attribution row.

V2: slope angle, land cover (NLCD), wind arrows (app only, greyed on web), a vector pipeline.

Rejected sources: tile.openstreetmap.org, OpenTopoMap, Esri, Google, Mapbox, onX, Gaia and CalTopo.

## Layer picker spec (app and web identical, one catalog)
- **Catalog.** `packages/shared/src/map/mapLayers.ts` exports `MAP_LAYERS`. Each entry has: id, group, label, source line, info text, vintage, legend stops, tile URL builder, origin, offline (`'pack'` or `'live-only'`), size per 640 acres, default opacity, and plan (`'free'` or `'club'`). The app, web, pack builder, CSP origins and attribution row all read it. No layer exists outside it.
- **Groups, in order:** Basemap, Hunting, Terrain, Weather, Club.
  - Basemap: Aerial, Topo, Hybrid. A radio group with 72x48 real thumbnails; the chosen one keeps the primary ring with a 2px offset.
  - Hunting: Public land, Property lines and owners, Roads and trails, Water.
  - Terrain: Contours, Hillshade, Slope angle, Land cover.
  - Weather: Wind and your scent, Wind arrows.
  - Club: Stands, Club areas, Hunters checked in.
- **Row.** Minimum 48px; two lines are fine. Layout: icon 20 | label (body 16) with a second line at 13px muted ("USGS PAD-US, 2024") | Offline badge | Info (i) | Switch.
  - The whole row toggles. Info and opacity each have their own 48px hit area.
  - The badge reads "Offline" (success) when the layer is in the pack, and "Needs signal" (warning) when it is not.
- **Recent.** Up to 3 chips at the top for the last overlays turned on, each 48px. Plus a "Reset to club default" ghost button.
- **Opacity.** An overlay that is on expands inline to a segmented control: Low 35 / Medium 65 / Full 100. It uses the existing radio-group or tabs, with no new dependency. A slider would need a new dependency, owner decision D6. Defaults: hillshade Low, contours Medium, parcels Medium, public land Medium.
- **Legend.** A "Legend" ghost button in the expanded row, and a dismissible chip bottom-left of the map at 13px on a halo. It must never cover the scale bar or footer.
- **Info sheet per layer.** What it shows, why a hunter cares, source and agency, vintage, accuracy, offline yes/no with size per 640 acres, and attribution. Parcels add: "Not a survey. Lines can be off 20 ft or more."
- **Search.** None until there are more than about 12 layers.
- **Persistence.** Basemap, switches and opacity are stored per device: expo-sqlite in the app (already a dependency), localStorage `hcm-layers` on the web. The club admin sets a club default in My club. Choices must survive an offline cold start.
- **Map order.** Overlays go under stands, labels, hunters and the property line. The property line has a variant that sits over parcels.
- **Performance.** At most 4 raster overlays on at once. Turning on a 5th asks which one to turn off.
- **Parity.** The same groups, labels and Info text on both. Where the web can't show a layer, the row is greyed with "Available in the app", never hidden.
- **Wording.** Mixed case. Say "Property lines and owners", never "cadastral".

## Offline packs
- **Pack v2.** A pack becomes a bundle:
  - aerial, topo and overlay PMTiles;
  - `parcels.geojson.gz`;
  - `manifest.json` listing layers, vintages and attributions.
- **Builder.** Needs fan-out (Step Functions or SQS).
- **Sizes for 640 acres:**
  - aerial z16: about 2.3 MB;
  - NAIP to z18: 10–14 MB;
  - NAIP to z19: 40–48 MB;
  - topo: 1.9 MB;
  - hillshade: 0.3 MB;
  - contours: 1–3 MB;
  - other overlays: 0.1–0.8 MB each.
- **Budgets.** 640 acres ≤ 25 MB; 4 sq mi ≤ 90 MB. maxBytes rises from 150 to 250 MB. z19 only for areas of 1 sq mi or less. The build dialog lists each layer's size. Never drop a layer silently.
- **Free offline.** Aerial, Topo and Hybrid, plus hillshade and water, all from cached services. Dynamic overlays are live-only, and the badge says so.

## Attribution
- **Credit line.** One credit line on the map, listing only the layers that are on. A full "Map data" row in the sheet.
- **Source.** Generated from the catalog.
- **Offline.** Credits are stored in the pack metadata.
- **Marks.** No Esri, Google or Mapbox marks.

## CSP and dependencies
- **New web img-src origins.** Derived from the catalog: carto.nationalmap.gov, edits.nationalmap.gov, and apps.fs.usda.gov (MVUM).
- **style-src.** Stays 'self'. No inline styles; opacity comes from classes or attributes. Prove it with the `cspViolations` test.
- **maplibre-gl.** Do not adopt it on the web in V1.
- **Dependencies.** V1 needs none. Any optional one, such as a slider, GDAL or a vector tile writer: ask first.

## Acceptance criteria (the UI Director judges these on screen)
- **Imagery.** At zoom 17, single trees, field edges and fence lines are readable.
- **Sun.** In the daylight theme, overlay lines are ≥ 2px with a halo, and text is 13px on a 3px halo at 4.5:1 contrast. Public land is separable for deuteranopia. Hillshade does not wash out the aerial.
- **Layers sheet.**
  - Opens in ≤ 300 ms.
  - Has groups, real thumbnails, badges and Recent chips.
  - Every control is ≥ 48px and works at 200% text.
  - Panning stays at 30+ fps with 4 overlays on.
  - Choices survive a restart and an offline cold start.
  - Web and app match.
- **Tiles.** Cached tiles: median < 300 ms. Dynamic tiles: median < 1 s, and a failed tile retries quietly instead of leaving a hole. From a pack: zero network calls in airplane mode.
- **Packs.** Within the budgets, with sizes listed before Start.
- **Ownership.** Tapping a parcel shows owner, acreage, source, date and the not-a-survey line. Counties with no data say "No parcel data here".

## Open decisions for the owner (Claude must not decide)
- **D1:** NAIP hi-res imagery in club packs, or stay at z16. The director recommends NAIP at z17–18, with z19 opt-in.
- **D2:** parcels and owner names. Free state data, a Regrid licence (about $4,500+/yr, unverified), or lines only. Which states first?
- **D3:** a vector pipeline and maplibre-gl on the web.
- **D4:** may free users read anonymous static tiles from our CloudFront?
- **D5:** the Free vs Club split. Proposed: all federal layers free; NAIP packs, parcels and in-pack overlays for Club.
- **D6:** an opacity slider dependency vs three steps. The director recommends three steps.
- **D7:** don't claim "better than onX" on the site until parcels and hi-res imagery are live.

## Order of work
1. **PR1: catalog and picker shell.** `mapLayers.ts`, the shared groups, rows, info, legend and opacity steps, persistence, real thumbnails, web and app parity, and tests. Ships the current layers, plus Hybrid on the web. No new hosts. (S3, S4, M5, M6)
2. **PR2: free cached overlays.** Hillshade, water and the Hybrid recipe, then contours and roads, with CSP origins from the catalog. (M4, S1, S2)
3. **PR3: public land.** PAD-US, with a legend and info sheets. (M3)
4. **PR4: pack v2.** The manifest bundle, a fan-out builder, per-layer sizes, and NAIP at z17–18 in club packs. (M1, M7) Needs D1.
5. **PR5: parcels for the launch states.** (M2) Needs D2.

The director reviews PR1 and PR2 on screen in dark and daylight, at 390px on the phone and at 1280 and 390 on the web. They want to see:
- the sheet at half and full detent;
- each overlay on and off at zoom 15 and 17;
- an airplane-mode capture;
- a pack size readout.
