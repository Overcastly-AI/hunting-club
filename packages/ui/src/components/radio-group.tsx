import { RadioGroup as RadioGroupPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { focusRing, invalidEdge, touchHit } from '../lib/styles';

/** A radio's round box: 16 on desktop, 20 on touch (RadioGroupItem, and its placeholder). */
export const radioBox = 'aspect-square size-check shrink-0 rounded-full';

export function RadioGroup({
  className,
  ...props
}: ComponentProps<typeof RadioGroupPrimitive.Root>) {
  return (
    <RadioGroupPrimitive.Root
      data-slot="radio-group"
      className={cn('grid gap-3', className)}
      {...props}
    />
  );
}

/** A radio (redesign spec 3): 16 on desktop, 20 on touch, the `--input` edge, a foreground dot. */
export function RadioGroupItem({
  className,
  ...props
}: ComponentProps<typeof RadioGroupPrimitive.Item>) {
  return (
    <RadioGroupPrimitive.Item
      data-slot="radio-group-item"
      className={cn(
        radioBox,
        'border border-input bg-background shadow-xs transition-colors disabled:cursor-not-allowed disabled:border-border disabled:bg-muted data-[state=checked]:border-foreground',
        touchHit,
        invalidEdge,
        focusRing,
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator
        data-slot="radio-group-indicator"
        className="flex size-full items-center justify-center"
      >
        <span className="size-1/2 rounded-full bg-foreground" />
      </RadioGroupPrimitive.Indicator>
    </RadioGroupPrimitive.Item>
  );
}
