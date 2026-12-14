/** A check-in's placement under a club's renumbered stand and zone ids (CheckInController.renumber). */
import type { MeshIdRenumbering, Placement } from './placement';

/**
 * `p` under the renumbered ids `ids`, or undefined when it names no stand or zone that changed
 * (CheckInController.renumber).
 */
export function renumberedPlacement(p: Placement, ids: MeshIdRenumbering): Placement | undefined {
  const changed = (id: number | undefined, map: ReadonlyMap<number, number> | undefined) => {
    const next = id ? map?.get(id) : undefined;
    return next !== undefined && next !== id ? next : undefined;
  };
  const standId = 'standId' in p ? changed(p.standId, ids.stands) : undefined;
  const zoneId = 'zoneId' in p ? changed(p.zoneId, ids.zones) : undefined;
  if (standId === undefined && zoneId === undefined) return undefined;
  return {
    ...p,
    ...(standId === undefined ? {} : { standId }),
    ...(zoneId === undefined ? {} : { zoneId }),
  };
}
