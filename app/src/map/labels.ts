import { STAND_STATUS_LABELS, STAND_TYPE_LABELS, describeFreshness } from '@huntclub/shared';

import type { HunterOnMap, HunterPlace, OpenStandOnMap } from './types';

/** Shown under a hunter who is walking. */
export const ON_THE_MOVE = 'On the move';
/** Shown under a hunter at an unnamed spot. */
export const UNNAMED_SPOT = 'Spot';
/** Shown when a club stand or zone name isn't on this phone yet. */
export const UNNAMED_STAND = 'Club stand';
export const UNNAMED_ZONE = 'Club zone';
/** Shown under a club stand nobody is in: the shared stand wording, as the club admin says it. */
export const OPEN_STAND = STAND_STATUS_LABELS.open;
/** Label beside your scent cone. */
export const YOUR_SCENT = 'Your scent';

/** The stand, spot or zone name, or "On the move" (with the zone if inside one). */
export function placeLabel(place: HunterPlace): string {
  switch (place.kind) {
    case 'stand':
    case 'zone':
      return place.name;
    case 'spot':
      return place.name ?? UNNAMED_SPOT;
    case 'moving':
      return place.zoneName ? `${ON_THE_MOVE} in ${place.zoneName}` : ON_THE_MOVE;
  }
}

/** A hunter plate's second line: who and how long ago their radio was heard ("Dale B., 2 min ago"). */
export function hunterPlateDetail(hunter: HunterOnMap, now: number): string {
  const { short } = describeFreshness(hunter.heardAt, now);
  // Mid-sentence: "Dale B., just now", "Dale B., time unknown".
  return `${hunter.displayName}, ${short.charAt(0).toLowerCase()}${short.slice(1)}`;
}

/** Screen-reader label, for example "Creek Stand, Dale, updated 2 minutes ago". */
export function hunterAccessibilityLabel(hunter: HunterOnMap, now: number): string {
  const heard = describeFreshness(hunter.heardAt, now);
  const parts = [placeLabel(hunter.place), hunter.displayName, `updated ${heard.spoken}`];
  if (heard.freshness === 'faded') parts.push('last known position');
  return parts.join(', ');
}

/** Screen-reader label, for example "Ridge Stand, ladder stand, available" ("Ridge Stand, available" with no type). */
export function openStandAccessibilityLabel(stand: OpenStandOnMap): string {
  const type = stand.type ? STAND_TYPE_LABELS[stand.type].toLowerCase() : undefined;
  return [stand.name, type, OPEN_STAND.toLowerCase()].filter(Boolean).join(', ');
}

/** Screen-reader label for your own marker. */
export function yourAccessibilityLabel(scentShown: boolean): string {
  return scentShown ? `You are here. ${YOUR_SCENT} drifts downwind` : 'You are here';
}
