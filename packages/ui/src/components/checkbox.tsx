import { UI_CHECK_STROKE } from '@huntclub/design';
import { Check } from 'lucide-react';
import { Checkbox as CheckboxPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { focusRing, invalidEdge, touchHit } from '../lib/styles';

/** Checkbox (redesign spec 3): 16 on desktop, 20 on touch, radius sm, the `--input` edge. */
export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'peer size-check shrink-0 rounded-sm border border-input bg-background shadow-xs transition-colors disabled:cursor-not-allowed disabled:border-border disabled:bg-muted data-[state=checked]:border-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-background',
        touchHit,
        invalidEdge,
        focusRing,
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="grid place-content-center text-current"
      >
        <Check className="size-[calc(var(--ui-check)-4px)]" strokeWidth={UI_CHECK_STROKE} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
