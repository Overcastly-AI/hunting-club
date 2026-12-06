// The regions our pre-built archives cover (the contours and public land build the same list):
// each its bounds and the US states whose PAD-US downloads it reads. Extend it by adding a region
// and building a new version of each archive with it in the list (infra/README.md "Contours",
// "Public land").
import type { Bounds } from '@huntclub/shared';
import { SAMPLE_PACK } from '@huntclub/shared/sample';

export type TileRegion = {
  label: string;
  bounds: Bounds;
  /** Two-letter codes of the states it lies in (PAD-US is downloaded by state). */
  states: readonly string[];
};

export const TILE_REGIONS: Readonly<Record<string, TileRegion>> = {
  alabama: { label: 'Alabama', bounds: [-88.48, 30.14, -84.88, 35.01], states: ['AL'] },
  // The dev clubs: the sample property (the demo club, the web's sign-in) and its pack's ground,
  // in Illinois.
  'dev-clubs': { label: 'Dev club areas', bounds: SAMPLE_PACK.bounds, states: ['IL'] },
};

/** Named regions (throws on a name TILE_REGIONS lacks). */
export function regionsNamed(names: readonly string[]): TileRegion[] {
  return names.map((name) => {
    const region = TILE_REGIONS[name];
    if (!region)
      throw new Error(`unknown region ${name}; known: ${Object.keys(TILE_REGIONS).join(', ')}`);
    return region;
  });
}
