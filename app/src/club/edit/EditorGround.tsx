import { sheetCovers } from '@huntclub/design';
import {
  isPlaced,
  overlayOpacity,
  propertyNamePlaces,
  propertyOfLabelId,
  standDraft,
  standDraftName,
  standsShown,
  type DrawSubject,
} from '@huntclub/shared';

import { PropertyLineLayer } from '../../map/components/PropertyLineLayer';
import { YouMarker } from '../../map/components/YouMarker';
import { ZoneNames, ZonesLayer } from '../../map/components/ZonesLayer';
import { mapLabels, splitPropertyNames } from '../../map/mapLabels';
import { MapGround } from '../../map/mapStyleTheme';
import { useTextScale } from '../../theme';
import type { ClubPlan, PlanStand } from '../store';
import { editCopy } from './copy';
import { CornerHandles, DrawnShape, ShapeHandle } from './EditLayers';
import { StandHandle, StandMarker } from './StandMarkers';
import type { EditorState } from './editorState';
import type { EditorActions } from './useEditorActions';
import type { EditorCamera } from './useEditorCamera';
import type { EditorLayout } from './useEditorLayout';
import type { EditorDispatch } from './useEditorState';

type Props = {
  plan: ClubPlan;
  state: EditorState;
  dispatch: EditorDispatch;
  actions: EditorActions;
  camera: EditorCamera;
  layout: EditorLayout;
  layers: { onLight: boolean; choices: Parameters<typeof overlayOpacity>[0] };
  /** The property or zone being drawn. */
  subject: DrawSubject | null;
};

/**
 * The club's marks on the editor's map, in the map style's theme (Red light's reds): its zones,
 * property lines and their names, the shape being drawn with its handles, the stands (one in hand
 * where it is carried, one put down where it went) and your dot.
 */
export function EditorGround(props: Props) {
  const { plan, state, actions, camera, layers, subject } = props;
  const { edit } = state;
  const { frame } = camera;
  const editingZone = edit?.kind === 'zone' ? edit.zoneId : undefined;
  const shownZones = plan.zones.filter((a) => a.id !== editingZone);
  const editingProperty = edit?.kind === 'property' ? (edit.propertyId ?? '') : undefined;
  const shownProperties = plan.properties.filter((p) => p.id !== editingProperty);
  const placedNames = usePlacedNames(plan, shownZones, shownProperties, camera, props.layout);
  return (
    <MapGround>
      <ZonesLayer
        id="club-zones"
        zones={shownZones}
        onLight={layers.onLight}
        opacity={overlayOpacity(layers.choices, 'areas')}
      />
      {shownProperties.length ? (
        <PropertyLineLayer id="club-line" shapes={shownProperties.map((p) => p.boundary)} />
      ) : null}
      <GroundNames {...props} placedNames={placedNames} />
      {edit && edit.kind !== 'stand' ? (
        <>
          <DrawnShape state={edit.draw} />
          <CornerHandles
            state={edit.draw}
            frame={frame}
            dispatch={actions.draw}
            label={subject!.corners}
          />
          <ShapeHandle state={edit.draw} frame={frame} dispatch={actions.draw} subject={subject!} />
        </>
      ) : null}
      <GroundStands {...props} />
      {/* Where Find me found you (UI review 2026-12-08: the map moved with no dot). */}
      {camera.you ? <YouMarker position={camera.you} accuracy={camera.accuracy} /> : null}
    </MapGround>
  );
}

/** The zones' and properties' names: at rest each opens its zone or property. */
function GroundNames({
  plan,
  state: { edit },
  actions,
  placedNames,
}: Props & { placedNames: ReturnType<typeof usePlacedNames> }) {
  const zoneName = (id: string) => plan.zones.find((a) => a.id === id)?.name ?? '';
  const propertyName = (labelId: string) =>
    plan.properties.find((p) => p.id === propertyOfLabelId(labelId))?.name ?? '';
  return (
    <>
      <ZoneNames
        labels={placedNames.zones}
        {...(edit
          ? {}
          : { onPress: actions.openZone, spoken: (id) => editCopy.zoneName(zoneName(id)) })}
      />
      <ZoneNames
        labels={placedNames.properties}
        {...(edit
          ? {}
          : {
              onPress: (id) => actions.openProperty(propertyOfLabelId(id) ?? ''),
              spoken: (id) => editCopy.propertyName(propertyName(id)),
            })}
      />
    </>
  );
}

/** The stands (one in hand where it is carried, one put down where it went), and one being placed. */
function GroundStands({ plan, state, dispatch, actions, camera: { frame } }: Props) {
  const { edit, lift } = state;
  const editingId = edit?.kind === 'stand' ? edit.draft.id : undefined;
  const stands = standsShown(plan.stands, lift ?? state.placing);
  // At rest only, and never while another stand is in hand or a save is on its way.
  const holdOf = (s: PlanStand) =>
    edit || actions.busy || (lift && lift.id !== s.id)
      ? undefined
      : {
          lifted: lift?.id === s.id,
          frame,
          onLift: () => dispatch({ type: 'hold', stand: s }),
          onCarry: (to: { lat: number; lon: number }) => dispatch({ type: 'carry', to }),
          onLetGo: actions.letGo,
          onMenu: () => dispatch({ type: 'openMenu', id: s.id }),
        };
  return (
    <>
      {stands
        .filter((s) => s.id !== editingId)
        .map((s: PlanStand) => (
          <StandMarker
            key={s.id}
            id={s.id}
            name={s.name}
            type={s.type}
            at={s}
            onPress={() =>
              edit ? undefined : actions.begin({ kind: 'stand', draft: standDraft(s) })
            }
            hold={holdOf(s)}
          />
        ))}
      {edit?.kind === 'stand' && isPlaced(edit.draft) ? (
        <StandHandle
          name={standDraftName(edit.draft)}
          type={edit.draft.type}
          at={edit.draft}
          frame={frame}
          onMove={actions.placeStand}
        />
      ) : null}
    </>
  );
}

/**
 * The properties' and zones' names where they fit (the shared rule, as on the Map tab), clear of
 * the stands and never under the sheet (`sheetCovers`). At rest each opens its property or zone;
 * while editing they are names only.
 */
function usePlacedNames(
  plan: ClubPlan,
  zones: ClubPlan['zones'],
  properties: ClubPlan['properties'],
  { frame }: EditorCamera,
  { sheet, sheetMap, insets, mapTop }: EditorLayout,
) {
  const textScale = useTextScale().scale;
  const labels = frame
    ? mapLabels({
        stands: plan.stands.map((s) => ({ id: s.id, name: s.name, type: s.type, position: s })),
        zones: [...zones, ...propertyNamePlaces(properties)],
        view: frame.view,
        size: frame.size,
        selected: null,
        covered: sheetCovers(sheet, sheetMap, { x: insets.left, y: mapTop }),
        textScale,
      }).zones
    : [];
  return splitPropertyNames(labels);
}
