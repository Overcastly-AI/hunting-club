// A labelled field (shadcn Field): the label, the control, an optional hint and, when the value
// is refused, what to fix, announced and tied to the control. Editors' panels and the admin's
// forms (Create club, Your name) all use it.
import { Field, FieldDescription, FieldError, FieldLabel } from '@huntclub/ui/components/field';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/** What the control needs to carry: its id (for the label), whether it is refused and why. */
export interface FieldA11y {
  id: string;
  'aria-invalid'?: true;
  'aria-describedby'?: string;
}

export function LabelledField(props: {
  label: string;
  /** The label for screen readers only, where a heading just above already names the field. */
  labelHidden?: boolean;
  hint?: ReactNode;
  error?: string | null | undefined;
  className?: string;
  children: (a11y: FieldA11y) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [props.hint ? hintId : null, props.error ? errorId : null]
    .filter(Boolean)
    .join(' ');
  return (
    <Field data-invalid={props.error ? true : undefined} className={props.className}>
      <FieldLabel htmlFor={id} className={props.labelHidden ? 'sr-only' : undefined}>
        {props.label}
      </FieldLabel>
      {props.children({
        id,
        ...(props.error ? { 'aria-invalid': true } : {}),
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
      })}
      {props.hint ? <FieldDescription id={hintId}>{props.hint}</FieldDescription> : null}
      <FieldError id={errorId}>{props.error}</FieldError>
    </Field>
  );
}

/**
 * After a refused submit, focus goes to the form's first refused field (UI review 2026-12-09),
 * so the keyboard and screen reader land on what to fix: put `ref` on the form and call
 * `focusFirstInvalid()` once the errors are set (it runs after they render).
 */
export function useFirstInvalidFocus() {
  const ref = useRef<HTMLFormElement>(null);
  const [asked, setAsked] = useState(0);
  useEffect(() => {
    if (asked) ref.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [asked]);
  return { ref, focusFirstInvalid: () => setAsked((n) => n + 1) };
}
