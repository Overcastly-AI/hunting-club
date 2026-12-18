import {
  DRAW_SUBJECTS,
  type DrawState,
  type DrawSubject,
  PROPERTY_NAME_LABEL,
  saveError,
} from '@huntclub/shared';
import { type ComponentProps } from 'react';
import { type MapFrame } from '../map/mapTypes';
import { DrawLayer } from '../map/DrawLayer';
import { DrawControls } from '../map/PropertyLineEditor';
import { StandFields, StandMarkerLayer } from '../map/StandEditor';
import { StandMover } from '../map/StandMove';
import { ZoneFields } from '../map/ZoneFields';
import {
  checkPropertyEdit,
  checkZoneEdit,
  type EditOf,
  type EditPlaces,
  refusalOf,
  standAt,
} from './clubEdit';
import { type ClubEditor } from './useClubEditor';

/** What each editor's overlay reads: the map's frame, the editor, and the club's places. */
interface OverlayProps<K extends 'move' | 'stand' | 'property' | 'zone'> {
  frame: MapFrame;
  edit: EditOf<K>;
  editor: ClubEditor;
  places: EditPlaces;
}

/** Move: the stand in hand, carried and put down on the map. */
function MoveOverlay({ frame, edit, editor }: OverlayProps<'move'>) {
  return (
    <StandMover
      frame={frame}
      lift={edit.lift}
      type={edit.stand.type}
      onCarry={(to) =>
        editor.setEdit({ ...edit, lift: { ...edit.lift, at: { lon: to[0], lat: to[1] } } })
      }
      onPutDown={(to) => editor.putDown(edit, to)}
      onCancel={editor.close}
    />
  );
}

/** A stand's editor: its marker to place on the map, and its fields. */
function StandOverlay({ frame, edit, editor }: OverlayProps<'stand'>) {
  const move = (to: [number, number]) => editor.setEdit(standAt(edit, to));
  const saved = edit.stand;
  return (
    <>
      <StandMarkerLayer frame={frame} draft={edit.draft} onMove={move} />
      <StandFields
        draft={edit.draft}
        onChange={(draft) => editor.setEdit({ ...edit, draft })}
        onPlaceAtCross={() => move(frame.projection.unproject(...frame.cross))}
        onSave={(fields) => editor.saves.stand(saved, fields)}
        onDelete={saved ? () => editor.saves.deleteStand(saved.id) : undefined}
        onCancel={editor.close}
      />
    </>
  );
}

/** What a shape's editor (a property's or a zone's) says beyond the shared shell. */
interface ShapeDrawProps extends OverlayProps<'property' | 'zone'> {
  /** What is drawn (DRAW_SUBJECTS): the draw bar's words and rule, and the fields' noun. */
  subject: DrawSubject;
  /** The shared rules for this shape as the club API checks them: what to fix, or null. */
  validate: (draw: DrawState) => string | null;
  onSave: (draw: DrawState) => Promise<void>;
  /** A saved shape's Delete (undefined while it is new). */
  onDelete: (() => Promise<void>) | undefined;
  /** More fields for this shape (a property's name label and deeded acres). */
  fields?: Pick<ComponentProps<typeof ZoneFields>, 'nameLabel' | 'acres'>;
}

/** A shape's editor: the shape drawn on the map, and its name, more fields and Delete. */
function ShapeDrawOverlay(props: ShapeDrawProps) {
  const { frame, edit, editor, subject } = props;
  return (
    <>
      <DrawLayer frame={frame} state={edit.draw} dispatch={editor.dispatch} subject={subject} />
      <DrawControls
        frame={frame}
        state={edit.draw}
        dispatch={editor.dispatch}
        subject={subject}
        validate={props.validate}
        fields={
          <ZoneFields
            {...props.fields}
            noun={subject.noun}
            name={edit.name}
            onName={(name) => editor.setEdit({ ...edit, name })}
            onDelete={props.onDelete}
            onDeleteError={(e) => editor.setEdit({ ...edit, error: saveError(e, subject.noun) })}
            error={edit.error}
          />
        }
        onSave={(_line, draw) => props.onSave(draw)}
        onCancel={editor.close}
      />
    </>
  );
}

/** A property's editor: its line drawn on the map, and its name, deeded acres and Delete. */
function PropertyOverlay(props: OverlayProps<'property'>) {
  const { edit, editor, places } = props;
  const saved = edit.property;
  return (
    <ShapeDrawOverlay
      {...props}
      subject={DRAW_SUBJECTS.property}
      validate={(draw) => refusalOf(checkPropertyEdit(edit, draw, places))}
      onSave={(draw) => editor.saves.property(edit, draw)}
      onDelete={saved ? () => editor.saves.deleteProperty(saved.id) : undefined}
      fields={{
        nameLabel: PROPERTY_NAME_LABEL,
        acres: { text: edit.acres, onChange: (acres) => editor.setEdit({ ...edit, acres }) },
      }}
    />
  );
}

/** A zone's editor: its shape drawn on the map, and its name and Delete. */
function ZoneOverlay(props: OverlayProps<'zone'>) {
  const { edit, editor, places } = props;
  const saved = edit.zone;
  return (
    <ShapeDrawOverlay
      {...props}
      subject={DRAW_SUBJECTS.zone}
      validate={(draw) => refusalOf(checkZoneEdit(edit, draw, places))}
      onSave={(draw) => editor.saves.zone(edit, draw)}
      onDelete={saved ? () => editor.saves.deleteZone(saved.id) : undefined}
    />
  );
}

/** What is being edited, drawn over the map by its editor (ClubMap's overlay). */
export function ClubEditorOverlay(props: {
  frame: MapFrame;
  editor: ClubEditor;
  places: EditPlaces;
}) {
  const { edit } = props.editor;
  if (!edit) return null;
  if (edit.kind === 'move') return <MoveOverlay {...props} edit={edit} />;
  if (edit.kind === 'stand') return <StandOverlay {...props} edit={edit} />;
  if (edit.kind === 'property') return <PropertyOverlay {...props} edit={edit} />;
  return <ZoneOverlay {...props} edit={edit} />;
}
