// Which of our hosted archives (the contours, public land) are not on the tile host yet, for the
// layer picker's `missing` (app and web): their rows say NOT_AVAILABLE_YET_NOTE instead of the
// map drawing nothing. React only, so it is a subpath of its own:
// `@huntclub/shared/useMissingArchives`.
import { useEffect, useState } from 'react';
import { missingArchiveServices, type ArchiveServiceId } from './tileHost';

/** The last answer, so a picker opened again starts from it while it asks again. */
let known: readonly ArchiveServiceId[] = [];

/**
 * The hosted archives the tile host answers 404 for, asked each time the picker opens (`open`;
 * one byte each). Offline, or with the host failing, nothing is counted missing.
 */
export function useMissingArchives(
  open = true,
  ask: () => Promise<ArchiveServiceId[]> = missingArchiveServices,
): readonly ArchiveServiceId[] {
  const [missing, setMissing] = useState(known);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void ask().then((ids) => {
      known = ids;
      if (live) setMissing(ids);
    });
    return () => {
      live = false;
    };
  }, [open, ask]);
  return missing;
}
