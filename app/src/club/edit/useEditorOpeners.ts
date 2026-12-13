import { newStand, suggestedPropertyName, suggestedZoneName } from '@huntclub/shared';

import type { ClubPlan, PlanProperty, PlanZone } from '../store';
import { propertyEdit, zoneEdit, type Edit } from './editorState';
import type { EditorCamera } from './useEditorCamera';
import type { EditorDispatch } from './useEditorState';

/** How the club map editor opens an editor: a saved zone or property, or a new stand or zone. */
export function useEditorOpeners({
  clubName,
  plan,
  dispatch,
  camera,
}: {
  clubName: string | undefined;
  plan: ClubPlan | null;
  dispatch: EditorDispatch;
  camera: EditorCamera;
}) {
  /** A saved area's or property's editor fits its shape into the open map. */
  const begin = (next: Edit | null, fit?: { boundary: PlanZone['boundary'] }) => {
    dispatch({ type: 'begin', edit: next });
    if (fit) camera.fitShape(fit.boundary);
  };
  const editZone = (zone: PlanZone) => begin(zoneEdit(zone, ''), zone);
  const editProperty = (property?: PlanProperty, loaded = plan) =>
    begin(
      propertyEdit(property, suggestedPropertyName(clubName ?? '', loaded?.properties.length ?? 0)),
      property,
    );
  return {
    begin,
    editZone,
    editProperty,
    openZone: (id: string) => {
      const zone = plan?.zones.find((a) => a.id === id);
      if (zone) editZone(zone);
    },
    openProperty: (id: string) => {
      const property = plan?.properties.find((p) => p.id === id);
      if (property) editProperty(property);
    },
    addStand: () => begin({ kind: 'stand', draft: newStand() }),
    addZone: () => begin(zoneEdit(undefined, suggestedZoneName(plan?.zones ?? []))),
  };
}
