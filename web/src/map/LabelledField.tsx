// A labelled field in an editor's panel (shadcn Field): the label, the control and, when the
// value is refused, what to fix, announced and tied to the control.
import { Field, FieldError, FieldLabel } from '@huntclub/ui/components/field';
import { useId, type ReactNode } from 'react';

/** What the control needs to carry: its id (for the label), whether it is refused and why. */
export interface FieldA11y {
  id: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
}

export function LabelledField(props: {
  label: string;
  error?: string | null | undefined;
  children: (a11y: FieldA11y) => ReactNode;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <Field data-invalid={props.error ? true : undefined}>
      <FieldLabel htmlFor={id}>{props.label}</FieldLabel>
      {props.children({
        id,
        ...(props.error ? { 'aria-invalid': true, 'aria-describedby': errorId } : {}),
      })}
      <FieldError id={errorId}>{props.error}</FieldError>
    </Field>
  );
}
