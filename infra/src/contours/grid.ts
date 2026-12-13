// The contour build's grid and blocks (plan.ts has the whole plan): the fixed grid of
// CELL_DEGREES cells a region's bounds touch, and the BLOCK_ZOOM tiles the build's parallel jobs
// each own. Pure functions, tested.
import { TILE_COVERAGE, tileBounds, tileRangeAt, type Bounds } from '@huntclub/shared';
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
