// The fields of a shape drawn on the club map (PropertyLineEditor's DrawControls), beside its
// corners: an area's name (DRAW_SUBJECTS.area), or a property's name and deeded acres
// (DRAW_SUBJECTS.property), and for a saved one, its Delete. What may be saved is checked by the
// shared rules (checkAreaName, checkProperty in @huntclub/shared), as the app's editor does.
import { AREA_NAME_LABEL, PLACE_NAME_MAX, PROPERTY_ACRES } from '@huntclub/shared';
import { Input } from '@huntclub/ui/components/input';
import { drawError } from './classes';
import { DeleteConfirm } from './DeleteConfirm';
import { LabelledField } from '../components/LabelledField';

export function AreaFields(props: {
  name: string;
  onName: (name: string) => void;
  /** What is drawn (default: an area) and its name field's label. */
  noun?: string;
  nameLabel?: string;
  /** A property's deeded acres as typed (blank: its line's), and its change. */
  acres?: { text: string; onChange: (text: string) => void } | undefined;
  /** A saved shape: it can be deleted, after a confirm step. */
  onDelete?: (() => Promise<void>) | undefined;
  onDeleteError: (error: unknown) => void;
  /** Why the delete failed (saveError). */
  error?: string | null;
}) {
  const { acres } = props;
  return (
    <>
      <LabelledField label={props.nameLabel ?? AREA_NAME_LABEL}>
        {(a11y) => (
          <Input
            {...a11y}
            maxLength={PLACE_NAME_MAX}
            value={props.name}
            onChange={(e) => props.onName(e.target.value)}
          />
        )}
      </LabelledField>
      {acres ? (
        <LabelledField label={PROPERTY_ACRES.label} hint={PROPERTY_ACRES.hint}>
          {(a11y) => (
            <Input
              {...a11y}
              inputMode="decimal"
              value={acres.text}
              onChange={(e) => acres.onChange(e.target.value)}
            />
          )}
        </LabelledField>
      ) : null}
      {props.onDelete ? (
        <DeleteConfirm
          noun={props.noun ?? 'area'}
          name={props.name}
          onDelete={props.onDelete}
          onError={props.onDeleteError}
        />
      ) : null}
      {props.error ? (
        <p className={drawError} role="alert">
          {props.error}
        </p>
      ) : null}
    </>
  );
}
