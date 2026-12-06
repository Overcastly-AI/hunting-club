/**
 * The tile host's copy of OpenFreeMap's TileJSON (@huntclub/shared tileHost): OpenFreeMap names
 * its current weekly build's tiles in it, on its own host; our copy names them on the tile host,
 * so MapLibre reads the vectors through it. Written by one Lambda (infra/lambda/tilejson-mirror)
 * during deploys and every hour; nothing else runs.
 */
import { mirrorTileJson, OPENFREEMAP_TILEJSON } from '@huntclub/shared/tileHost';

export interface TileJsonMirrorDeps {
  fetch: (url: string) => Promise<{ status: number; json(): Promise<unknown> }>;
  /** Stores the copy (S3, at OPENFREEMAP_TILEJSON.key). */
  putObject: (key: string, body: string) => Promise<void>;
  /** The tile host's https origin. */
  host: string;
}

/**
 * Fetches the upstream TileJSON and stores our copy; returns the copy's tile template. A failure
 * stores nothing, so the last good copy keeps serving.
 */
export async function refreshTileJson(deps: TileJsonMirrorDeps): Promise<string> {
  const response = await deps.fetch(OPENFREEMAP_TILEJSON.upstream);
  if (response.status !== 200)
    throw new Error(`OpenFreeMap TileJSON request failed (${response.status})`);
  const copy = mirrorTileJson(await response.json(), deps.host);
  await deps.putObject(OPENFREEMAP_TILEJSON.key, JSON.stringify(copy));
  return (copy.tiles as string[])[0]!;
}
