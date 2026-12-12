// The contour build's plan (owner decision 2026-12-06): which elevation tiles to read, how GDAL
// turns them into lines and how tippecanoe tiles the lines. Pure functions, tested; the commands
// run in bin/contours.ts (on the Contours workflow's runner, or a workstation with GDAL and
// tippecanoe from apt).
//
// The country is cut into a fixed grid of CELL_DEGREES cells. A region is the cells its bounds
// touch, so regions that overlap share cells and never draw a line twice. Each cell reads its
// Terrarium tiles at CONTOURS.demZoom plus a one-tile margin, so lines run whole through its
// edges, and keeps only the lines inside the cell itself, so neighbours meet exactly.
//
// The build runs in blocks, one parallel job each: a block is one tile at BLOCK_ZOOM (a z6 tile
// is about 5.6 degrees, some 100 cells) and owns every archive tile under it. Its job builds the
// coverage's cells that touch it, so its own tiles are whole, and the join keeps each block's
// own tiles only (@huntclub/pmtiles planJoin): no tile is merged, the inputs and the output are
// streamed, and a national archive (15 to 30 GB) never has to fit a runner's disk.
import {
  CONTOURS,
  contourMinTileZoom,
  EARTH_CIRCUMFERENCE_METRES,
  FEET_PER_METRE,
  mercatorXY,
  STYLE_TILES,
  tileBounds,
  TILE_COVERAGE,
  tileMercatorBox,
  tileRangeAt,
  type Bounds,
  type TileRange,
} from '@huntclub/shared';
import { APP_NAME } from '@huntclub/shared/app';
import { regionsNamed } from '@huntclub/shared/tileRegions';

/** The grid's cell size, degrees: about 45 x 55 km, some 600 elevation tiles. */
export const CELL_DEGREES = 0.5;

/** One grid cell: its column and row (west and south edges / CELL_DEGREES) and bounds. */
export type Cell = { id: string; bounds: Bounds };

const cellOf = (col: number, row: number): Cell => ({
  id: `${col}_${row}`,
  bounds: [
    col * CELL_DEGREES,
    row * CELL_DEGREES,
    (col + 1) * CELL_DEGREES,
    (row + 1) * CELL_DEGREES,
  ],
});

/** The cells a set of bounds touch, each once, west to east then south to north. */
export function cellsOf(regions: readonly Bounds[]): Cell[] {
  const cells = new Map<string, Cell>();
  for (const [west, south, east, north] of regions) {
    for (let col = Math.floor(west / CELL_DEGREES); col * CELL_DEGREES < east; col++)
      for (let row = Math.floor(south / CELL_DEGREES); row * CELL_DEGREES < north; row++) {
        const cell = cellOf(col, row);
        cells.set(cell.id, cell);
      }
  }
  return [...cells.values()];
}

/** The cells of named regions (@huntclub/shared/tileRegions; throws on a name it lacks). */
export const regionCells = (names: readonly string[]): Cell[] =>
  cellsOf(regionsNamed(names).map((region) => region.bounds));

/** The coverage's cells (tileCoverage.ts TILE_COVERAGE: what the automatic build builds). */
export const coverageCells = (): Cell[] => regionCells(TILE_COVERAGE.regions);

/**
 * The tile zoom of a block (one build job): every archive tile (CONTOURS.minTileZoom and
 * deeper) lies under exactly one block tile. A z6 block is at most about 150 cells: some 3 hours
 * of a runner at the slowest measured cell (inside the 6-hour job limit), and the lower 48 are
 * some 70 blocks (inside a matrix's 256 jobs).
 */
export const BLOCK_ZOOM = 6;

/** A block: its tile at BLOCK_ZOOM, as `z-x-y` (a job's name and its shard's file name). */
export type Block = { id: string; x: number; y: number };

const blockOf = (x: number, y: number): Block => ({ id: `${BLOCK_ZOOM}-${x}-${y}`, x, y });

/** A block from its id (throws on anything else). */
export function parseBlock(id: string): Block {
  const match = /^(\d+)-(\d+)-(\d+)$/.exec(id);
  if (!match || Number(match[1]) !== BLOCK_ZOOM) throw new Error(`not a block: ${id}`);
  return blockOf(Number(match[2]), Number(match[3]));
}

/**
 * The blocks cells touch, each once, in the cells' order: a coverage's first regions (Alabama,
 * the dev clubs) are its first blocks, so they are built first.
 */
export function blocksOf(cells: readonly Cell[]): Block[] {
  const blocks = new Map<string, Block>();
  for (const cell of cells) {
    const r = tileRangeAt(cell.bounds, BLOCK_ZOOM);
    for (let x = r.minX; x <= r.maxX; x++)
      for (let y = r.minY; y <= r.maxY; y++) {
        const block = blockOf(x, y);
        if (!blocks.has(block.id)) blocks.set(block.id, block);
      }
  }
  return [...blocks.values()];
}

/**
 * How far past a block's edge its cells reach, degrees: a cell just outside still feeds the
 * buffer of the block's edge tiles (where a line is drawn across the tile edge).
 */
export const BLOCK_MARGIN_DEGREES = 0.01;

/** The cells a block's job builds: those that touch it (within BLOCK_MARGIN_DEGREES). */
export function blockCells(cells: readonly Cell[], block: Block): Cell[] {
  const [west, south, east, north] = tileBounds(BLOCK_ZOOM, block.x, block.y);
  const m = BLOCK_MARGIN_DEGREES;
  return cells.filter(
    ({ bounds: [w, s, e, n] }) => w < east + m && west - m < e && s < north + m && south - m < n,
  );
}

/** Whether an archive tile is the block's own (it lies under the block's tile). */
export function blockOwns(block: Block, z: number, x: number, y: number): boolean {
  if (z < BLOCK_ZOOM) throw new Error(`tile ${z}/${x}/${y} is above the blocks`);
  const shift = 2 ** (z - BLOCK_ZOOM);
  return Math.floor(x / shift) === block.x && Math.floor(y / shift) === block.y;
}

/** The elevation tiles a cell reads: its own at CONTOURS.demZoom and a one-tile margin. */
export function cellTiles(cell: Cell): TileRange {
  const r = tileRangeAt(cell.bounds, CONTOURS.demZoom);
  const last = 2 ** r.z - 1;
  return {
    z: r.z,
    minX: Math.max(0, r.minX - 1),
    maxX: Math.min(last, r.maxX + 1),
    minY: Math.max(0, r.minY - 1),
    maxY: Math.min(last, r.maxY + 1),
  };
}

/** A downloaded tile's file name inside its cell's folder. */
export const demTileFile = (z: number, x: number, y: number): string => `${z}-${x}-${y}.png`;

/** The files a cell's build writes in its folder, in order. */
export const CELL_FILES = {
  /** The tiles as one three-band image (a VRT, then a tiled GeoTIFF GDAL reads quickly). */
  mosaic: 'mosaic.vrt',
  rgb: 'rgb.tif',
  /** The elevation in feet (a VRT over rgb.tif). */
  feet: 'feet.vrt',
  lines: 'lines.fgb',
  /** Line-delimited GeoJSON (no record separators, as `.geojsonl`). */
  geojson: 'lines.geojsonl',
} as const;

/**
 * A GDAL VRT mosaic of a cell's Terrarium PNGs in Web Mercator: three bands (red, green, blue),
 * each tile placed by its column and row. `have` says which tiles were downloaded (one the bucket
 * lacks is left out).
 */
export function mosaicVrt(range: TileRange, have: (x: number, y: number) => boolean): string {
  const size = STYLE_TILES.dem.tileSize;
  const cols = range.maxX - range.minX + 1;
  const rows = range.maxY - range.minY + 1;
  const [minX, , , maxY] = tileMercatorBox(range.z, range.minX, range.minY);
  const maxX = tileMercatorBox(range.z, range.maxX, range.maxY)[2];
  const res = (maxX - minX) / (cols * size);
  const band = (n: number) => {
    const sources: string[] = [];
    for (let x = range.minX; x <= range.maxX; x++)
      for (let y = range.minY; y <= range.maxY; y++) {
        if (!have(x, y)) continue;
        sources.push(
          `<SimpleSource><SourceFilename relativeToVRT="1">${demTileFile(range.z, x, y)}</SourceFilename>` +
            `<SourceBand>${n}</SourceBand><SrcRect xOff="0" yOff="0" xSize="${size}" ySize="${size}"/>` +
            `<DstRect xOff="${(x - range.minX) * size}" yOff="${(y - range.minY) * size}" xSize="${size}" ySize="${size}"/></SimpleSource>`,
        );
      }
    return `<VRTRasterBand dataType="Byte" band="${n}">${sources.join('')}</VRTRasterBand>`;
  };
  return (
    `<VRTDataset rasterXSize="${cols * size}" rasterYSize="${rows * size}">` +
    `<SRS>EPSG:3857</SRS><GeoTransform>${minX}, ${res}, 0, ${maxY}, 0, ${-res}</GeoTransform>` +
    `${band(1)}${band(2)}${band(3)}</VRTDataset>`
  );
}

/**
 * The Terrarium encoding, metres = red * 256 + green + blue / 256 - 32768, as each band's scale
 * into feet (the offset rides on the red band).
 */
export const TERRARIUM_FEET = [
  { band: 1, scale: 256 * FEET_PER_METRE, offset: -32768 * FEET_PER_METRE },
  { band: 2, scale: FEET_PER_METRE, offset: 0 },
  { band: 3, scale: FEET_PER_METRE / 256, offset: 0 },
] as const;

/**
 * The mosaic as elevation in feet: one Float32 band, GDAL's built-in `sum` of the three colour
 * bands scaled by TERRARIUM_FEET (no Python, nothing written: gdal_contour reads it directly).
 */
export function feetVrt(range: TileRange): string {
  const size = STYLE_TILES.dem.tileSize;
  const width = (range.maxX - range.minX + 1) * size;
  const height = (range.maxY - range.minY + 1) * size;
  const [minX, , , maxY] = tileMercatorBox(range.z, range.minX, range.minY);
  const res = (tileMercatorBox(range.z, range.maxX, range.maxY)[2] - minX) / width;
  const sources = TERRARIUM_FEET.map(
    ({ band, scale, offset }) =>
      `<ComplexSource><SourceFilename relativeToVRT="1">${CELL_FILES.rgb}</SourceFilename>` +
      `<SourceBand>${band}</SourceBand><ScaleOffset>${offset}</ScaleOffset><ScaleRatio>${scale}</ScaleRatio></ComplexSource>`,
  );
  return (
    `<VRTDataset rasterXSize="${width}" rasterYSize="${height}">` +
    `<SRS>EPSG:3857</SRS><GeoTransform>${minX}, ${res}, 0, ${maxY}, 0, ${-res}</GeoTransform>` +
    `<VRTRasterBand dataType="Float32" band="1" subClass="VRTDerivedRasterBand">` +
    `<PixelFunctionType>sum</PixelFunctionType><SourceTransferType>Float32</SourceTransferType>` +
    `${sources.join('')}</VRTRasterBand></VRTDataset>`
  );
}

/** A cell's bounds in Web Mercator metres (ogr2ogr's -clipsrc, in the DEM's own system). */
export function cellMercator(cell: Cell): [number, number, number, number] {
  const metres = (lon: number, lat: number) => {
    const [x, y] = mercatorXY(lon, lat);
    return [(x - 0.5) * EARTH_CIRCUMFERENCE_METRES, (0.5 - y) * EARTH_CIRCUMFERENCE_METRES];
  };
  const [west, south, east, north] = cell.bounds;
  return [...metres(west, south), ...metres(east, north)] as [number, number, number, number];
}

/** The GDAL commands for one cell (run in the cell's folder): lines in feet, clipped to the cell. */
export function cellCommands(cell: Cell): [string, string[]][] {
  return [
    [
      'gdal_translate',
      ['-q', '-of', 'GTiff', '-co', 'TILED=YES', CELL_FILES.mosaic, CELL_FILES.rgb],
    ],
    [
      'gdal_contour',
      [
        '-q',
        '-a',
        CONTOURS.field,
        '-i',
        String(CONTOURS.interval),
        CELL_FILES.feet,
        CELL_FILES.lines,
      ],
    ],
    [
      'ogr2ogr',
      [
        ...['-f', 'GeoJSONSeq', '-t_srs', 'EPSG:4326'],
        ...['-clipsrc', ...cellMercator(cell).map(String)],
        ...['-lco', 'COORDINATE_PRECISION=6', CELL_FILES.geojson, CELL_FILES.lines],
      ],
    ],
  ];
}

/**
 * The archive's zoom bands (CONTOURS.tileSteps): tile zooms `from` to `to` keep the lines at a
 * multiple of `every` ft. Each band is tiled on its own and the bands joined (tippecanoe 2.49
 * loses lines that share a tile when their per-feature minzooms differ).
 */
export const CONTOUR_BANDS = CONTOURS.tileSteps.map((step, i) => ({
  ...step,
  to: (CONTOURS.tileSteps[i + 1]?.from ?? CONTOURS.maxTileZoom + 1) - 1,
}));

/**
 * One line from ogr2ogr as tippecanoe reads it, with its elevation in whole feet, and the tile
 * zoom it is kept from (CONTOURS.tileSteps); null for a line the map never draws (at or below
 * sea level: the coast, and the sea floor in the elevation).
 */
export function contourFeature(line: string): { json: string; minZoom: number } | null {
  const feature = JSON.parse(line) as {
    properties?: Record<string, unknown>;
    geometry?: unknown;
  };
  const raw = feature.properties?.[CONTOURS.field];
  if (typeof raw !== 'number' || !feature.geometry) return null;
  const ele = Math.round(raw);
  const minZoom = contourMinTileZoom(ele);
  if (ele <= 0 || minZoom === null) return null;
  const json = JSON.stringify({
    type: 'Feature',
    properties: { [CONTOURS.field]: ele },
    geometry: feature.geometry,
  });
  return { json, minZoom };
}

/** tippecanoe's arguments for one band: one `contour` layer, every line kept, a PMTiles archive. */
export function tippecanoeArgs(
  input: string,
  output: string,
  band: { from: number; to: number },
): string[] {
  return [
    ...['-o', output, '--force', '--quiet', '-l', CONTOURS.sourceLayer],
    `-Z${band.from}`,
    `-z${band.to}`,
    // Lines are never dropped (a missing contour reads as flat ground); tiles simplify instead.
    '--no-feature-limit',
    '--no-tile-size-limit',
    '--simplification=4',
    '-P',
    input,
  ];
}

/** The archive's name and credit in its metadata (tile-join's, and the blocks' join's). */
export const CONTOUR_ARCHIVE_NAME = {
  name: `${APP_NAME} contours`,
  attribution: CONTOURS.attribution,
} as const;

/** tile-join's arguments: a cell's bands, or a block's cells, into one archive. */
export const tileJoinArgs = (inputs: readonly string[], output: string): string[] => [
  ...['-o', output, '--force', '--quiet', '--no-tile-size-limit'],
  ...['-n', CONTOUR_ARCHIVE_NAME.name, '-A', CONTOUR_ARCHIVE_NAME.attribution],
  ...inputs,
];
