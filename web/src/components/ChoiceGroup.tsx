import { Label } from '@huntclub/ui/components/label';
import { RadioGroup, RadioGroupItem } from '@huntclub/ui/components/radio-group';
import type { LucideIcon } from 'lucide-react';
import { useId, type ReactNode } from 'react';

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
    <div className="grid gap-1">
      <p id={`${id}-name`} className="m-0 text-section-head text-muted-foreground">
        {props.label}
      </p>
      <RadioGroup
        aria-labelledby={`${id}-name`}
        value={props.value}
        onValueChange={(next) => props.onChange(next as T)}
        className="gap-0"
      >
        {props.choices.map(({ value, label, icon: Icon, hint }) => (
          <div key={value} className="flex min-h-list-row items-center gap-3 px-2 py-1">
            <RadioGroupItem value={value} id={`${id}-${value}`} />
            <Label htmlFor={`${id}-${value}`} className="flex-1 gap-3 self-stretch">
              {Icon ? (
                <Icon aria-hidden className="size-icon shrink-0 text-muted-foreground" />
              ) : null}
              <span className="grid gap-0.5">
                <span>{label}</span>
                {hint ? (
                  <span className="text-small font-normal text-muted-foreground">{hint}</span>
                ) : null}
              </span>
            </Label>
          </div>
        ))}
      </RadioGroup>
    </div>
  );
}
