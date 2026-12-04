// What the clubhouse board's map frames: the club's ground, as the Map tab opens on it, widened
// to keep everyone out and every help or overdue pin on the map (a hunter outside the line is
// never cut off the wall). With no ground (no line, pack or stands yet), everyone out and the
// clubhouse, as before the club synced.
import type { LatLon } from '@huntclub/mesh';

import { boundsCorners } from '../map/clubGround';
import type { Bounds } from '../map/tiles';

export function boardFramePoints({
  property,
  hunters,
  pins,
  clubhouse,
}: {
  /** The club's ground (propertyBounds), if known. */
  property: Bounds | undefined;
  hunters: readonly LatLon[];
  /** Help and overdue pins. */
  pins: readonly LatLon[];
  /** The board's own radio, used only when the club's ground is not known. */
  clubhouse: LatLon | undefined;
}): LatLon[] {
  const anchor = property ? boundsCorners(property) : clubhouse ? [clubhouse] : [];
  return [...anchor, ...hunters, ...pins];
}
