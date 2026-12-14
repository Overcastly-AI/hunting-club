import type { LatLon } from '@huntclub/mesh';
import {
  DRAW_SUBJECTS,
  drawTitle,
  PLACE_NAME_MAX,
  PROPERTY_ACRES,
  PROPERTY_NAME_LABEL,
  STAND_MOVE,
  standEditTitle,
  undoMove,
  ZONE_NAME_LABEL,
  type DrawSubject,
} from '@huntclub/shared';
import type { ReactNode } from 'react';

import { TextField } from '../../../ui';
import { RefusedEdits } from '../../RefusedEdits';
import type { ClubPlan, PlanStand } from '../../store';
import { editCopy } from '../copy';
import { editorMode, type Edit, type EditorState } from '../editorState';
import { deleteTarget } from '../deleteTarget';
import { type Panel } from '../ShapeTools';
import { shapePanel } from '../shapePanel';
import type { EditorActions } from '../useEditorActions';
import type { EditorDispatch } from '../useEditorState';
import { DeleteStep } from './DeleteStep';
import { menuPanel } from './menuPanel';
import { movePanel } from './movePanel';
import { restPanel } from './restPanel';
import { standPanel } from './standPanel';

type Props = {
  clubId: string;
  clubName: string | undefined;
  plan: ClubPlan | null;
  state: EditorState;
  dispatch: EditorDispatch;
  actions: EditorActions;
  /** The ground under the open map's cross, once the map has a view. */
  atCross: LatLon | null;
};

/** The property or zone being drawn (DRAW_SUBJECTS), or null. */
export const subjectOf = (edit: Edit | null): DrawSubject | null =>
  edit?.kind === 'property' || edit?.kind === 'zone' ? DRAW_SUBJECTS[edit.kind] : null;

/**
 * What the pill and the sheet say in each of the editor's modes (editorMode): the title, the
 * peek's line and tools, and the body above them. A saved stand or zone's Delete step leads the
 * body, so at half it is in view above the how-to and the fields, never under them (the peek,
 * and so the map's budget, is unchanged).
 */
export function editorPanel(props: Props): { title: string; panel: Panel; body: ReactNode } {
  const { state, actions } = props;
  const stands = props.plan?.stands ?? [];
  const mode = editorMode(state, stands);
  const menuStand = stands.find((s) => s.id === state.menuId);
  const title = titleOf(props, mode, menuStand);
  const panel = modePanel(props, mode, menuStand);
  const deleting = deleteTarget(state.edit);
  if (!deleting) return { title, panel, body: panel.body };
  const body = (
    <>
      <DeleteStep
        key={deleting.id}
        confirming={state.edit?.kind === 'stand' && !!state.edit.deleting}
        noun={deleting.noun}
        name={deleting.name}
        busy={actions.busy}
        onDelete={() => actions.remove(deleting)}
      />
      {panel.body}
    </>
  );
  return { title, panel, body };
}

function titleOf(
  { state, clubName }: Props,
  mode: ReturnType<typeof editorMode>,
  menuStand: PlanStand | undefined,
): string {
  const { edit, lift } = state;
  if (mode === 'move') return STAND_MOVE.title(lift!.name);
  if (mode === 'menu') return menuStand!.name;
  if (!edit) return clubName ?? editCopy.title;
  return edit.kind === 'stand' ? standEditTitle(edit.draft) : drawTitle(subjectOf(edit)!);
}

function modePanel(
  props: Props,
  mode: ReturnType<typeof editorMode>,
  menuStand: PlanStand | undefined,
): Panel {
  const { state, dispatch, actions, atCross } = props;
  if (mode === 'move')
    return movePanel({
      onPutAtCross: () => atCross && actions.letGo(atCross),
      canPutAtCross: !!atCross,
    });
  if (mode === 'menu')
    return menuPanel({
      name: menuStand!.name,
      onAction: (action) => dispatch({ type: 'menuAction', action, stand: menuStand! }),
    });
  if (mode === 'lifted') return { status: STAND_MOVE.lifted, actions: null, body: null };
  return state.edit ? editPanel(props, state.edit) : idlePanel(props);
}

/** Nothing open: the club's places, Add, and the last change's Undo. */
function idlePanel({ state, dispatch, actions, plan, clubId }: Props): Panel {
  const { undo } = state;
  return restPanel({
    properties: plan?.properties ?? [],
    zones: plan?.zones ?? [],
    message: state.message,
    ...(undo ? { onUndo: () => actions.undo(undoMove(undo)) } : {}),
    busy: actions.busy,
    refused: <RefusedEdits clubId={clubId} />,
    onMenu: () => dispatch({ type: 'reveal' }),
    onProperty: actions.openProperty,
    onAddProperty: () => actions.editProperty(),
    onAddStand: actions.addStand,
    onAddZone: actions.addZone,
    onZone: actions.openZone,
  });
}

/** A stand, property or zone open: its fields and, for a shape, its drawing tools. */
function editPanel({ state, dispatch, actions, atCross }: Props, edit: Edit): Panel {
  const raise = () => dispatch({ type: 'detent', detent: 'full' });
  if (edit.kind === 'stand')
    return standPanel({
      draft: edit.draft,
      onChange: (draft) => dispatch({ type: 'change', edit: { kind: 'stand', draft } }),
      onPutAtCross: () => atCross && actions.placeStand(atCross),
      canPutAtCross: atCross !== null,
      onNameFocus: raise,
      nameError: state.nameError,
      error: state.error,
    });
  return shapePanel({
    subject: subjectOf(edit)!,
    state: edit.draw,
    dispatch: actions.draw,
    atCross,
    error: state.error,
    fields: shapeFields(edit, raise, (next) => dispatch({ type: 'change', edit: next })),
  });
}

/** A zone's name, or a property's name and acreage; a field's focus raises the sheet. */
function shapeFields(
  edit: Extract<Edit, { kind: 'property' | 'zone' }>,
  raise: () => void,
  change: (next: Edit) => void,
): ReactNode {
  if (edit.kind === 'zone')
    return (
      <TextField
        label={ZONE_NAME_LABEL}
        value={edit.name}
        maxLength={PLACE_NAME_MAX}
        onFocus={raise}
        onChangeText={(name) => change({ ...edit, name })}
      />
    );
  return (
    <>
      <TextField
        label={PROPERTY_NAME_LABEL}
        value={edit.name}
        maxLength={PLACE_NAME_MAX}
        onFocus={raise}
        onChangeText={(name) => change({ ...edit, name })}
      />
      <TextField
        label={PROPERTY_ACRES.label}
        description={PROPERTY_ACRES.hint}
        value={edit.acres}
        keyboardType="decimal-pad"
        onFocus={raise}
        onChangeText={(acres) => change({ ...edit, acres })}
      />
    </>
  );
}
