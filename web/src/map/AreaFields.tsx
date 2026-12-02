// An area's own fields while its shape is drawn (PropertyLineEditor with DRAW_SUBJECTS.area): its
// name, checked by the shared area name rule (checkAreaName, areaDraft.ts in @huntclub/shared,
// as the app's editor does), and for a saved area, Delete area.
import { AREA_NAME_LABEL, PLACE_NAME_MAX } from '@huntclub/shared';
import { Field, Input } from '../components/ui';
import { DeleteConfirm } from './DeleteConfirm';

export function AreaFields(props: {
  name: string;
  onName: (name: string) => void;
  /** A saved area: it can be deleted, after a confirm step. */
  onDelete?: (() => Promise<void>) | undefined;
  onDeleteError: (error: unknown) => void;
  /** Why the delete failed (saveError). */
  error?: string | null;
}) {
  return (
    <>
      <Field label={AREA_NAME_LABEL}>
        <Input
          maxLength={PLACE_NAME_MAX}
          value={props.name}
          onChange={(e) => props.onName(e.target.value)}
        />
      </Field>
      {props.onDelete ? (
        <DeleteConfirm
          noun="area"
          name={props.name}
          onDelete={props.onDelete}
          onError={props.onDeleteError}
        />
      ) : null}
      {props.error ? (
        <p className="draw__error" role="alert">
          {props.error}
        </p>
      ) : null}
    </>
  );
}
