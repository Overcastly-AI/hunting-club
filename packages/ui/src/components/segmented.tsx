import type { ComponentProps, KeyboardEvent, ReactNode } from 'react';
import { cn } from '../lib/utils';
import { tabsListClass, tabsTriggerClass } from './tabs';

/** How far each arrow key moves the choice (the ARIA radio group pattern: all four arrows). */
const ARROW_STEP: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/** The option a key moves the choice to from `at` among `count`, or null for any other key. */
function keyTarget(key: string, at: number, count: number): number | null {
  const step = ARROW_STEP[key];
  if (step !== undefined) return (at + step + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

/** A key pressed on one of the group's radios: chooses the radio it moves to, if any. */
function moveByKey(
  event: KeyboardEvent<HTMLDivElement>,
  choose: (radio: HTMLElement | undefined, index: number) => void,
) {
  const radios = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')];
  const at = radios.indexOf(event.target as HTMLElement);
  const next = at < 0 ? null : keyTarget(event.key, at, radios.length);
  if (next === null) return;
  event.preventDefault();
  choose(radios[next], next);
}

/**
 * One choice among a few short options (a layer's Low, Medium, Full), drawn as the Tabs' track
 * and triggers. It is a radio group (role radiogroup, each option a radio with aria-checked), not
 * tabs: nothing under it is a panel the choice shows, and a tab with no panel names a missing one
 * (aria-controls). One Tab stop, the chosen option itself (a roving tabindex, never the group:
 * Radix's RadioGroup made the group the stop, so Tab landed on no radio); every arrow key moves
 * the choice and focus with it, round from the last to the first, and Home and End go to the
 * ends (the ARIA radio group pattern). Each option takes the track's `active` look through its
 * `data-state`, as the public site's static tabs do (tabsTriggerClass). Name it with
 * `aria-label` or `aria-labelledby`.
 */
export function Segmented<T extends string>({
  value,
  options,
  onValueChange,
  className,
  ...props
}: Omit<ComponentProps<'div'>, 'children' | 'onChange'> & {
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onValueChange: (value: T) => void;
}) {
  const chosen = options.findIndex((option) => option.value === value);
  // With nothing chosen, the first option is the Tab stop.
  const stop = Math.max(0, chosen);
  // Focus goes with the choice, even where a click does not focus a button (Safari).
  const choose = (radio: HTMLElement | undefined, index: number) => {
    radio?.focus();
    const option = options[index];
    if (option && option.value !== value) onValueChange(option.value);
  };
  return (
    <div
      role="radiogroup"
      data-slot="segmented"
      className={cn(tabsListClass, className)}
      onKeyDown={(event) => moveByKey(event, choose)}
      {...props}
    >
      {options.map((option, index) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={index === chosen}
          tabIndex={index === stop ? 0 : -1}
          data-slot="segmented-item"
          data-state={index === chosen ? 'active' : 'inactive'}
          className={tabsTriggerClass}
          onClick={(event) => choose(event.currentTarget, index)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
