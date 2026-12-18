// What the layer picker reads from the tile host (app and web): which of our hosted archives (the
// contours, public land) are not on it yet, so their rows say NOT_AVAILABLE_YET_NOTE instead of
// the map drawing nothing; and whether it answered at all, so the app's rows say Needs signal
// only while the phone has none. React only, so it is a subpath of its own:
// `@huntclub/shared/useTileHost`.
import { useEffect, useState } from 'react';
import { checkTileHost, type ArchiveServiceId, type TileHostCheck } from '../tiles/tileHost';

/** The picker's view of the tile host. */
export type TileHostState = {
  missing: readonly ArchiveServiceId[];
  /** The host answered the last look (true), every look failed (false), or none has finished yet (null). */
  signal: boolean | null;
};

/** The last answer, so a picker opened again starts from it while it asks again. */
let known: TileHostState = { missing: [], signal: null };

/**
 * Asks the tile host each time the picker opens (`open`; one byte per hosted archive). Offline,
 * or with the host failing, nothing is counted missing and `signal` is false.
 */
export function useTileHost(
  open = true,
  ask: () => Promise<TileHostCheck> = checkTileHost,
): TileHostState {
  const [state, setState] = useState(known);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void ask().then((found) => {
      known = found;
      if (live) setState(found);
    });
    return () => {
      live = false;
    };
  }, [open, ask]);
  return state;
}
