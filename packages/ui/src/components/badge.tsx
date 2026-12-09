import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { focusRing, touchHit } from '../lib/styles';
import { cn } from '../lib/utils';

/**
 * Badge (redesign spec 5): 22 tall, 13/500, radius md. Tone badges carry an icon (14) and a word:
 * status is never colour alone. `count` is the 20 tall tabular count. A badge that is a control
 * (`asChild` over a button or link: a chip such as My club's "2 need you") keeps its shape and
 * takes the 48 x 48 touch hit area and the focus ring (UI review 2026-12-09, second pass), drawn
 * 48 tall on touch (the touch floor, as Button: UAT 2026-12-09 measured the hit area 45).
 */
export const badgeVariants = cva(
  'inline-flex w-fit shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-md border border-transparent text-badge [&>svg]:pointer-events-none [&>svg]:size-badge-icon',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground',
        secondary: 'bg-secondary text-secondary-foreground',
        outline: 'border-border text-foreground',
        success: 'bg-success-tint text-success',
        warning: 'bg-warning-tint text-warning',
        info: 'bg-info-tint text-info',
        destructive: 'bg-destructive-tint text-destructive',
      },
      size: {
        default: 'h-badge px-2',
        count: 'h-count min-w-count px-1.5 tabular-nums',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'default' },
  },
);

export function Badge({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'span';
  return (
    <Comp
      data-slot="badge"
      className={cn(
        badgeVariants({ variant, size }),
        // A chip is on the touch floor (WEB_TOUCH_FLOOR_CONTROLS `chip`): a 48 px box on touch.
        asChild && [touchHit, focusRing, 'cursor-pointer touch:min-h-hit'],
        className,
      )}
      {...props}
    />
  );
}
