import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { Separator } from './separator';

/**
 * Buttons joined into one object (redesign spec 5): the shared edge and radius, 1 px dividers.
 * `hud` is the map's icon group: the HUD fill over imagery, radius lg, shadow-lg; on touch its
 * cells are 48 tall so neighbouring hit areas touch but never overlap.
 */
export const buttonGroupVariants = cva(
  'flex w-fit items-stretch [&>*]:focus-visible:relative [&>*]:focus-visible:z-10',
  {
    variants: {
      orientation: {
        horizontal:
          '[&>*:not(:first-child)]:rounded-l-none [&>*:not(:first-child)]:border-l-0 [&>*:not(:last-child)]:rounded-r-none',
        vertical:
          'flex-col [&>*:not(:first-child)]:rounded-t-none [&>*:not(:first-child)]:border-t-0 [&>*:not(:last-child)]:rounded-b-none',
      },
      surface: {
        plain: '',
        hud: 'rounded-lg border border-hud-border bg-hud shadow-lg backdrop-blur-md [&>*]:border-0 [&>*:first-child]:rounded-t-lg [&>*:last-child]:rounded-b-lg [&>[data-slot=button]]:touch:h-hit',
      },
    },
    defaultVariants: { orientation: 'horizontal', surface: 'plain' },
  },
);

export function ButtonGroup({
  className,
  orientation,
  surface,
  ...props
}: ComponentProps<'div'> & VariantProps<typeof buttonGroupVariants>) {
  return (
    <div
      role="group"
      data-slot="button-group"
      data-orientation={orientation ?? 'horizontal'}
      className={cn(buttonGroupVariants({ orientation, surface }), className)}
      {...props}
    />
  );
}

/** A 1 px divider between joined buttons. */
export function ButtonGroupSeparator({
  className,
  orientation = 'vertical',
  ...props
}: ComponentProps<typeof Separator>) {
  return (
    <Separator
      data-slot="button-group-separator"
      orientation={orientation}
      className={cn('self-stretch bg-border', className)}
      {...props}
    />
  );
}
