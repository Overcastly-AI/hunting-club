import { polygonBounds, standsShown, type Bounds, type Stand } from '@huntclub/shared';
import { boundsCentre, planBounds } from '../map/plan';
import { type Edit, type EditPlaces, lonLatOf } from './clubEdit';

/** What is being edited is drawn by its editor, not as part of the plan. */
function shownPlaces(
  edit: Edit | null,
  places: EditPlaces & { stands: readonly Stand[] },
  moved: Parameters<typeof standsShown>[1],
) {
  const { zones, properties, stands } = places;
  return {
    zones: edit?.kind === 'zone' ? zones.filter((a) => a.id !== edit.zone?.id) : zones,
    properties:
      edit?.kind === 'property' ? properties.filter((p) => p.id !== edit.property?.id) : properties,
    stands: standsShown(
      edit?.kind === 'stand' || edit?.kind === 'move'
        ? stands.filter((s) => s.id !== edit.stand?.id)
        : stands,
      moved,
    ),
  };
}

/** A saved stand or zone is brought into the open map when its editor opens. */
function editFocus(edit: Edit | null) {
  const at: [number, number] | null =
    edit?.kind === 'stand' && edit.stand
      ? [edit.stand.lon, edit.stand.lat]
      : edit?.kind === 'zone' && edit.zone
        ? lonLatOf(boundsCentre(polygonBounds(edit.zone.boundary)))
        : null;
  const key =
    edit?.kind === 'stand'
      ? edit.stand?.id
      : edit?.kind === 'zone'
        ? edit.zone?.id
        : edit?.kind === 'property'
          ? edit.property?.id
          : undefined;
  return { at, key };
}

/**
 * Each editor opens with the properties filling the open map (else everything drawn; with
 * nothing drawn yet, the map stays where the admin found the property). A saved area's or
 * property's editor fits that shape itself, so its corners spread over the open map.
 */
function editFit(
  edit: Edit | null,
  properties: EditPlaces['properties'],
  bounds: Bounds | null,
  focusKey: string | undefined,
) {
  const fitBounds =
    edit?.kind === 'zone' && edit.zone
      ? polygonBounds(edit.zone.boundary)
      : edit?.kind === 'property' && edit.property
        ? polygonBounds(edit.property.boundary)
        : (planBounds({ lines: properties.map((p) => p.boundary), zones: [], stands: [] }) ??
          bounds);
  // Move keeps the map where the admin picked the stand up.
  return edit && edit.kind !== 'move' && fitBounds
    ? { key: `${edit.kind}:${focusKey ?? 'new'}`, bounds: fitBounds }
    : null;
}

/** How the map shows an edit: the plan without what is edited, and where it focuses and fits. */
export function editFrame(
  edit: Edit | null,
  places: EditPlaces & { stands: readonly Stand[]; bounds: Bounds | null },
  moved: Parameters<typeof standsShown>[1],
) {
  const focus = editFocus(edit);
  return {
    shown: shownPlaces(edit, places, moved),
    focus,
    fit: editFit(edit, places.properties, places.bounds, focus.key),
  };
}
