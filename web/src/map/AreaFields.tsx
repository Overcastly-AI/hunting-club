// An area's own fields while its shape is drawn (PropertyLineEditor with DRAW_SUBJECTS.area): its
// name, checked by the shared area name rule (checkAreaName, areaDraft.ts in @huntclub/shared,
// as the app's editor does), and for a saved area, Delete area.
import { AREA_NAME_LABEL, PLACE_NAME_MAX } from '@huntclub/shared';
import { Input } from '@huntclub/ui/components/input';
import { drawError } from './classes';
import { DeleteConfirm } from './DeleteConfirm';
import { LabelledField } from '../components/LabelledField';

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
      <LabelledField label={AREA_NAME_LABEL}>
        {(a11y) => (
          <Input
            {...a11y}
            maxLength={PLACE_NAME_MAX}
            value={props.name}
            onChange={(e) => props.onName(e.target.value)}
          />
        )}
      </LabelledField>
      {props.onDelete ? (
        <DeleteConfirm
          noun="area"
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
