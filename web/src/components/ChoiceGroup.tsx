import { Label } from '@huntclub/ui/components/label';
import { RadioGroup, RadioGroupItem } from '@huntclub/ui/components/radio-group';
import type { LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import { CHOICE } from './choiceFrame';

export interface Choice<T extends string> {
  value: T;
  label: ReactNode;
  icon?: LucideIcon;
  /** A 13 muted line under the label. */
  hint?: ReactNode;
}

/**
 * One of a few choices as radio rows (a basemap, a billing cycle, the theme): the group's 13
 * muted name, then each choice a 40 row (the 48 hit on touch) whose whole label picks it.
 */
export function ChoiceGroup<T extends string>(props: {
  label: string;
  choices: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const id = useId();
  return (
    <div className={CHOICE.group}>
      <p id={`${id}-name`} className={CHOICE.name}>
        {props.label}
      </p>
      <RadioGroup
        aria-labelledby={`${id}-name`}
        value={props.value}
        onValueChange={(next) => props.onChange(next as T)}
        className={CHOICE.list}
      >
        {props.choices.map(({ value, label, icon: Icon, hint }) => (
          <div key={value} className={CHOICE.row}>
            <RadioGroupItem value={value} id={`${id}-${value}`} />
            <Label htmlFor={`${id}-${value}`} className={CHOICE.label}>
              {Icon ? (
                <Icon aria-hidden className="size-icon shrink-0 text-muted-foreground" />
              ) : null}
              <span className={CHOICE.words}>
                <span>{label}</span>
                {hint ? <span className={CHOICE.hint}>{hint}</span> : null}
              </span>
            </Label>
          </div>
        ))}
      </RadioGroup>
    </div>
  );
}
