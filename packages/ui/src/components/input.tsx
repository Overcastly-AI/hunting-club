import type { ComponentProps, PointerEvent } from 'react';
import { cn } from '../lib/utils';
import { controlEdge, focusRing, invalidEdge, touchHit } from '../lib/styles';

/**
 * Input and Select trigger classes: 36 tall on desktop and drawn at least 48 on touch (the touch
 * floor, `webControlSize`, as Button and Tabs: UI review 2026-12-09 round 3 measured Filter
 * stands at 36, the season picker and Find a member at 44), whatever height a screen asks for;
 * 16 px text (iOS zoom floor). Raised over its wrapper's hit area, so a tap on the field itself
 * reaches it.
 */
export const fieldClasses = cn(
  'relative z-[1] h-field touch:min-h-hit w-full min-w-0 rounded-md px-3 text-field text-foreground transition-colors file:border-0 file:bg-transparent file:text-label disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
  controlEdge,
  invalidEdge,
  focusRing,
);

/**
 * The wrapper that gives a field its 48 px touch hit area: an <input> or <select> draws no
 * ::after, so its wrapper carries it (under the field), and a press on that margin focuses the
 * field.
 */
export function FieldHit({ className, onPointerDown, ...props }: ComponentProps<'span'>) {
  return (
    <span
      data-slot="field-hit"
      className={cn('inline-flex w-full', touchHit, className)}
      onPointerDown={(e: PointerEvent<HTMLSpanElement>) => {
        onPointerDown?.(e);
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        e.currentTarget.querySelector<HTMLElement>('input, select')?.focus();
      }}
      {...props}
    />
  );
}

export function Input({
  className,
  type,
  wrapperClassName,
  ...props
}: ComponentProps<'input'> & { wrapperClassName?: string }) {
  return (
    <FieldHit className={wrapperClassName}>
      <input
        type={type}
        data-slot="input"
        className={cn(fieldClasses, 'py-1', className)}
        {...props}
      />
    </FieldHit>
  );
}
