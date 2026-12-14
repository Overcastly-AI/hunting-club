// The contour build's plan (src/contours/plan.ts, grid.ts): the grid, the GDAL inputs and the lines
// tippecanoe reads. The commands themselves run in the Contours workflow (one cell on every
// change to the build, the coverage's archive when it is not up yet).
import {
  CHEAHA,
  CONTOURS,
  TILE_COVERAGE,
  TILE_COVERAGES,
  tileBounds,
  tileXY,
} from '@huntclub/shared';
import { SAMPLE_PACK } from '@huntclub/shared/sample';
import {
  BLOCK_ZOOM,
  blockCells,
  blockOwns,
  blocksOf,
  CELL_DEGREES,
  cellsOf,
  coverageCells,
  parseBlock,
  regionCells,
} from '../src/contours/grid';
import {
  CONTOUR_ARCHIVE_NAME,
  CONTOUR_BANDS,
  cellCommands,
  cellMercator,
  cellTiles,
  contourFeature,
  feetVrt,
  mosaicVrt,
  TERRARIUM_FEET,
  tileJoinArgs,
  tippecanoeArgs,
} from '../src/contours/plan';

const [cheahaLon, cheahaLat] = CHEAHA;
const cheahaCell = regionCells(['alabama']).find(
  (c) =>
    c.bounds[0] <= cheahaLon &&
    cheahaLon < c.bounds[2] &&
    c.bounds[1] <= cheahaLat &&
    cheahaLat < c.bounds[3],
)!;

describe('the grid', () => {
  it('cuts regions into fixed cells, each once where regions overlap', () => {
    const a = cellsOf([[-86, 33, -85, 34]]);
    expect(a).toHaveLength(4);
    expect(
      cellsOf([
        [-86, 33, -85, 34],
        [-85.6, 33.6, -85.4, 33.8],
      ]),
    ).toHaveLength(4);
    expect(a[0]!.bounds).toEqual([-86, 33, -86 + CELL_DEGREES, 33 + CELL_DEGREES]);
  });

  it('covers Alabama and the dev clubs (the sample property)', () => {
    expect(cheahaCell.id).toBe('-172_66');
    const sample = cellsOf([SAMPLE_PACK.bounds]);
    const ids = new Set(regionCells(['alabama', 'dev-clubs']).map((c) => c.id));
    for (const c of sample) expect(ids.has(c.id)).toBe(true);
    expect(() => regionCells(['atlantis'])).toThrow('unknown region atlantis');
  });

  it("builds the coverage's regions when none are named", () => {
    expect(coverageCells()).toEqual(regionCells(TILE_COVERAGE.regions));
  });

  it('builds in blocks, Alabama first, each block owning the tiles under it', () => {
    const cells = regionCells(TILE_COVERAGES.starter.regions);
    const blocks = blocksOf(cells);
    const cheaha = tileXY(cheahaLon, cheahaLat, BLOCK_ZOOM);
    expect(blocks[0]).toEqual(parseBlock(`${BLOCK_ZOOM}-${blocks[0]!.x}-${blocks[0]!.y}`));
    expect(blocks.map((b) => b.id)).toContain(`${BLOCK_ZOOM}-${cheaha.x}-${cheaha.y}`);
    // Every cell is built by a block it touches, and each archive tile has one owner.
    const built = new Set(blocks.flatMap((b) => blockCells(cells, b).map((c) => c.id)));
    expect([...built].sort()).toEqual(cells.map((c) => c.id).sort());
    const tile = tileXY(-85.8086, 33.4853, CONTOURS.maxTileZoom);
    const owners = blocks.filter((b) => blockOwns(b, CONTOURS.maxTileZoom, tile.x, tile.y));
    expect(owners.map((b) => b.id)).toEqual([`${BLOCK_ZOOM}-${cheaha.x}-${cheaha.y}`]);
    expect(() => blockOwns(blocks[0]!, BLOCK_ZOOM - 1, 0, 0)).toThrow('above the blocks');
    expect(() => parseBlock('7-1-2')).toThrow('not a block');
  });
});

describe('the grid', () => {
  it("builds a block's cells that touch it, so its edge tiles are whole", () => {
    const cells = regionCells(['alabama']);
    for (const block of blocksOf(cells)) {
      const [west, south, east, north] = tileBounds(BLOCK_ZOOM, block.x, block.y);
      for (const cell of cells) {
        const [w, s, e, n] = cell.bounds;
        const inside = w < east && west < e && s < north && south < n;
        if (inside) expect(blockCells(cells, block)).toContainEqual(cell);
      }
    }
  });

  it('fits the lower 48 in one run: blocks within a matrix, each within a job', () => {
    const cells = regionCells(TILE_COVERAGES.lower48.regions);
    const blocks = blocksOf(cells);
    // About 4,200 cells in some 66 blocks (infra/README.md "Contours").
    expect(cells.length).toBeGreaterThan(4_000);
    expect(cells.length).toBeLessThan(4_500);
    expect(blocks.length).toBeLessThanOrEqual(256);
    const largest = Math.max(...blocks.map((b) => blockCells(cells, b).length));
    // At 80 s a cell (the slowest measured), within the job's 350 minutes.
    expect(largest * 80).toBeLessThan(350 * 60);
    // Alabama and the dev clubs first.
    const starter = blocksOf(regionCells(TILE_COVERAGES.starter.regions)).map((b) => b.id);
    expect(blocks.slice(0, starter.length).map((b) => b.id)).toEqual(starter);
  });

  it("reads a cell's elevation tiles with a one-tile margin", () => {
    const r = cellTiles(cheahaCell);
    expect(r.z).toBe(CONTOURS.demZoom);
    const [west, , , north] = tileBounds(r.z, r.minX + 1, r.minY + 1);
    expect(west).toBeLessThanOrEqual(cheahaCell.bounds[0]);
    expect(north).toBeGreaterThanOrEqual(cheahaCell.bounds[3]);
  });
});

describe('GDAL', () => {
  it('decodes Terrarium to feet', () => {
    // Red 128, green 0, blue 0 is sea level; one more green is a metre.
    const feet = (rgb: number[]) =>
      TERRARIUM_FEET.reduce((sum, b) => sum + rgb[b.band - 1]! * b.scale + b.offset, 0);
    expect(feet([128, 0, 0])).toBeCloseTo(0, 6);
    expect(feet([128, 100, 128])).toBeCloseTo(100.5 * 3.28084, 6);
  });

  it('mosaics the tiles it has at their places, in Web Mercator', () => {
    const r = { z: 14, minX: 10, maxX: 11, minY: 20, maxY: 20 };
    const vrt = mosaicVrt(r, (x) => x === 11);
    expect(vrt).toContain('rasterXSize="512" rasterYSize="256"');
    expect(vrt).toContain('<SRS>EPSG:3857</SRS>');
    expect(vrt).not.toContain('14-10-20.png');
    expect(vrt.match(/14-11-20\.png/g)).toHaveLength(3);
    expect(vrt).toContain('<DstRect xOff="256" yOff="0"');
    expect(feetVrt(r)).toContain('<PixelFunctionType>sum</PixelFunctionType>');
  });

  it('draws every 20 ft and keeps only the lines inside the cell', () => {
    const [contour, clip] = cellCommands(cheahaCell).slice(1);
    expect(contour![1]).toEqual(expect.arrayContaining(['-i', String(CONTOURS.interval)]));
    const box = cellMercator(cheahaCell);
    expect(clip![1]).toEqual(expect.arrayContaining(['-clipsrc', ...box.map(String)]));
    expect(box[0]).toBeCloseTo(-9573476.2, 0);
  });
});

describe('the lines tippecanoe reads', () => {
  const line = (ele: number) =>
    JSON.stringify({
      type: 'Feature',
      properties: { [CONTOURS.field]: ele },
      geometry: {
        type: 'LineString',
        coordinates: [
          [0, 0],
          [1, 1],
        ],
      },
    });

  it('keeps whole feet and the zoom each line is kept from', () => {
    const feature = contourFeature(line(2200.0000001))!;
    expect(feature.minZoom).toBe(10);
    expect(JSON.parse(feature.json)).toEqual({
      ...JSON.parse(line(2200)),
      properties: { [CONTOURS.field]: 2200 },
    });
    expect(contourFeature(line(1240))!.minZoom).toBe(12);
    expect(contourFeature(line(1220))!.minZoom).toBe(14);
  });

  it('drops the coast and the sea floor', () => {
    expect(contourFeature(line(0))).toBeNull();
    expect(contourFeature(line(-40))).toBeNull();
  });

  it('tiles each zoom band of lines into one layer, every line kept', () => {
    expect(CONTOUR_BANDS).toEqual([
      { from: 10, to: 11, every: 200 },
      { from: 12, to: 13, every: 40 },
      { from: 14, to: 14, every: 20 },
    ]);
    const args = tippecanoeArgs('in.geojsonl', 'out.pmtiles', CONTOUR_BANDS[1]!);
    expect(args).toEqual(
      expect.arrayContaining(['-o', 'out.pmtiles', '-l', CONTOURS.sourceLayer, '-Z12', '-z13']),
    );
    expect(args).toContain('--no-feature-limit');
  });
});

describe('lines the build cannot use, and the join', () => {
  it('drops a line with no elevation or no geometry', () => {
    const properties = { [CONTOURS.field]: 400 };
    expect(contourFeature(JSON.stringify({ type: 'Feature', properties }))).toBeNull();
    expect(
      contourFeature(JSON.stringify({ type: 'Feature', geometry: {}, properties: {} })),
    ).toBeNull();
  });

  it('joins archives under the contours name and credit', () => {
    expect(tileJoinArgs(['a.pmtiles', 'b.pmtiles'], 'out.pmtiles')).toEqual([
      ...['-o', 'out.pmtiles', '--force', '--quiet', '--no-tile-size-limit'],
      ...['-n', CONTOUR_ARCHIVE_NAME.name, '-A', CONTOUR_ARCHIVE_NAME.attribution],
      'a.pmtiles',
      'b.pmtiles',
    ]);
  });
});
