import { Input } from '@huntclub/ui/components/input';
import type { ReactNode } from 'react';
import { CopyButton } from './CopyButton';
import { LabelledField } from './LabelledField';

/**
 * A value to hand on, read only, with its copy button beside it (redesign spec 6.6): the invite's
 * join link and Club settings' Club ID. Focusing the field selects it, so it can still be copied
 * by hand when the browser will not.
 */
export function CopyField(props: {
  label: string;
  hint?: ReactNode;
  value: string;
  /** The copy button's name: what it copies ("Copy invite link"). */
  copyLabel: string;
  inputClassName?: string;
  testId?: string;
}) {
  return (
    <LabelledField label={props.label} hint={props.hint}>
      {(field) => (
        <div className="flex items-center gap-2">
          <Input
            {...field}
            readOnly
            value={props.value}
            data-testid={props.testId}
            onFocus={(e) => e.currentTarget.select()}
            wrapperClassName="min-w-0 flex-1"
            className={props.inputClassName}
          />
          <CopyButton text={props.value} label={props.copyLabel} />
        </div>
      )}
    </LabelledField>
  );
}
