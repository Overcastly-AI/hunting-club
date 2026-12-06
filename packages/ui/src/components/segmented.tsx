import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/utils';
import { tabsListClass, tabsTriggerClass } from './tabs';

/**
 * One choice among a few short options (a layer's Low, Medium, Full), drawn as the Tabs' track
 * and triggers. It is a radio group, not tabs: nothing under it is a panel the choice shows, and
 * a tab with no panel names a missing one (aria-controls). The arrow keys move the choice, as
 * the Tabs' do. Each option takes the track's `active` look through its `data-state`, as the
 * public site's static tabs do (tabsTriggerClass).
 */
export function Segmented<T extends string>({
  value,
  options,
  onValueChange,
  className,
  ...props
}: Omit<
  ComponentProps<typeof RadioGroupPrimitive.Root>,
  'value' | 'defaultValue' | 'onValueChange' | 'children'
> & {
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onValueChange: (value: T) => void;
}) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="segmented"
      value={value}
      onValueChange={(next) => onValueChange(next as T)}
      orientation="horizontal"
      className={cn(tabsListClass, className)}
      {...props}
    >
      {options.map((option) => (
        <RadioGroupPrimitive.Item
          key={option.value}
          value={option.value}
          data-slot="segmented-item"
          data-state={option.value === value ? 'active' : 'inactive'}
          className={tabsTriggerClass}
        >
          {option.label}
        </RadioGroupPrimitive.Item>
      ))}
    </RadioGroupPrimitive.Root>
  );
}
