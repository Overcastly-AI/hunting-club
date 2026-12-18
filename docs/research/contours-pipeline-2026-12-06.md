# Contours pipeline (2026-12-06)

MapLibre phase 1 put Hunt Hybrid, Hunt Topo and Night Scout in one style catalog (`packages/shared/src/map/mapStyle.ts`). Contours are not drawn by the styles yet. The catalog has a slot for them, and this note is the plan for the tiles that fill it.

**Status:** proposal. Nothing here is installed. Every tool below is a new dependency and needs approval (CLAUDE.md, "Ask before adding a dependency"). Where to host the tiles depends on owner decision D4 (a CloudFront mirror of our own).

## What the styles expect (the slot)
- `CONTOUR_SOURCE` in `mapStyle.ts`:
  - It is `null` today, so the Contours overlay is still the live USGS export (`OVERLAY_TILES.contours`, Needs signal).
  - Setting it to `{ url: 'pmtiles://…', attribution }` draws vector contours in every style, using the palettes' `contour` colours in packages/design.
- Each contour is a line in the vector source layer `contour`, with two properties:
  - `ele_ft`: the elevation in feet (a whole number), shown as labels like 1,240'.
  - `index`: 1 on index lines (every 200 ft; every 100 ft close in), 0 on minor lines (every 40 ft; 20 ft close in).
- Zooms:
  - Minor lines from z12, index lines from z12, labels from z13 (on index lines only).
  - The tiles stop at z14, and MapLibre overzooms past that, as it does for the OpenFreeMap vectors.
- The test is in `packages/shared/src/map/__tests__/mapStyle.test.ts`: "leave contours out until the pre-built tiles ship".

## Why pre-built tiles, not contours computed on the device
- `maplibre-contour` (BSD-3, onthegomap) computes contours in the browser from the same Terrarium DEM the hillshade already reads. It relies on GL JS `addProtocol`, which runs JavaScript in the map's worker.
- MapLibre Native, which is what the app uses, has no JavaScript protocol hook. So `maplibre-contour` would put contours on the web only, which breaks the iOS/Android/web parity rule.
- Pre-built vector tiles in one PMTiles archive work everywhere:
  - The web reads them over HTTP range requests.
  - The app reads `pmtiles://` natively (see "MapLibre React Native 11.5.1" below).
  - Per-club extracts can sit in the club's offline pack, so contours work offline. That is the main reason hunters want them.

## Pipeline
1. **DEM.** Use USGS 3DEP 1/3 arc-second (about 10 m) seamless cloud-optimized GeoTIFFs:
   - public domain, on S3 (`prd-tnm`), free to read, no key;
   - for CONUS, about 900 one-degree tiles;
   - 1 m lidar exists for most of the country but not all of it, so stick to 1/3" for one consistent product.
2. **Contour lines.** Run `gdal_contour` on each one-degree tile:
   - in feet (scale the DEM ×3.28084 first);
   - a 20 ft interval, flagging `index` where `ele_ft % 100 == 0`;
   - output to FlatGeobuf or GeoJSONSeq;
   - a 1-pixel overlap between tiles, so lines join at the seams.
3. **Generalize per zoom and tile.** Run `tippecanoe`, which writes `.pmtiles` itself (v2.17 and later), with these settings:
   - source layer `contour`;
   - z10–14;
   - at z12 keep only `ele_ft % 40 == 0` and the index lines (`-j` feature filter);
   - from z13, every 20 ft;
   - `--simplification` and `--drop-densest-as-needed` keep each tile under 500 KB.
   - Alternative: `planetiler` (Apache-2.0, Java) with a custom profile reading the FlatGeobuf files. It is faster on one big machine but means more code of ours.
4. **Per-club extracts.** Use `pmtiles extract` (go-pmtiles, BSD-3), which cuts the club's bounding box out of the national archive with no re-tiling. These extracts go into the club's offline pack beside its raster pack. The app already reads packs as `pmtiles://file…`.
5. **Hosting.** Put one national `contours.pmtiles` on S3:
   - served through CloudFront once D4 says yes;
   - until then, nothing ships, because free users never call our backend and there is no free third-party host for US 10 m contours;
   - the web reads it by range requests, and so does the app when online.

## Dependencies needing approval
| Tool | License | Used for | Runs where |
|---|---|---|---|
| GDAL (`gdal_contour`, `gdalwarp`) | MIT/X | Contour lines from the DEM | Build machine only (not in the app or web bundles) |
| tippecanoe 2.x (felt) | BSD-2 | Vector tiles written straight to PMTiles | Build machine only |
| go-pmtiles CLI | BSD-3 | `extract` for club packs, `verify` | Build machine, and later the pack builder |
| planetiler (alternative to tippecanoe) | Apache-2.0 | Faster national build | Build machine only |
| maplibre-contour (not recommended) | BSD-3 | Contours computed on the fly on the web | Web bundle. Breaks parity, so no |

The style needs no new runtime dependency. maplibre-gl (approved) and MapLibre Native already read `pmtiles://` vector sources.

## Costs (estimates, us-east-1, December 2026 list prices)
- **One national build:**
  - roughly 10–20 hours on a 32-vCPU spot instance, about $10–$20, run as an on-demand AWS Batch/Fargate Spot job or on a workstation;
  - a one-off job, so no always-on compute;
  - reading 3DEP from S3 in us-west-2 costs nothing within the region; across regions, about 250 GB of input is about $5 of transfer.
- **Storage:** a CONUS contour PMTiles at z10–14 is estimated at 20–40 GB, which is about $0.50–$0.95 a month in S3 Standard.
- **Serving (after D4):**
  - CloudFront's always-free tier covers 1 TB and 10 million requests a month;
  - a hunter's session reads about 50–200 range requests of 10–60 KB, so the free tier covers about 50,000 sessions a month;
  - after that, about $0.085/GB plus $0.01 per 10,000 requests.
- **Club packs:** extracts add about 1–5 MB per club area, which is negligible in S3.
- **Rebuilds:** rebuild only when 3DEP publishes a new release (yearly at most).

## MapLibre React Native 11.5.1 (checked in node_modules, 2026-12-06)
- **Native SDKs:** MapLibre Native iOS 6.31.0 (podspec `$MLRN_NATIVE_VERSION`) and Android 13.6.1 (`org.maplibre.reactnative.nativeVersion`).
- **`pmtiles://`: works.**
  - The app has drawn club packs as `pmtiles://file://…` raster sources since the map-pack milestone. MapLibre Native has read PMTiles since iOS 6.8 and Android 11.7.
  - Vector PMTiles use the same code path, so contour tiles need no app change beyond setting `CONTOUR_SOURCE` (and the pack extract for offline use).
- **Terrain (3D): no.**
  - MLRN 11.5.1 exports only the `TerrainSpecification` type (from the style spec). It has no `Terrain` component and no camera pitch-with-terrain API.
  - MapLibre Native at these versions does not render style `terrain`: it ignores the key. `RasterDEMSource` and the `hillshade` layer work, and the styles use them.
  - 3D is out of scope for phase 1 anyway. When it comes, the web can use GL JS `terrain`, and the app has to wait for native support. Shipping it on the web alone would break parity, so it stays off on both.
