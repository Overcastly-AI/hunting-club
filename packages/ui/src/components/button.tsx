import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { controlIcon, focusRing, textLink, touchHit } from '../lib/styles';

/**
 * Button (redesign spec 3 and 5). Drawn 36 tall on desktop (`sm` 32, `lg` 40, `icon` 36 square)
 * and 4 taller on touch; on a coarse pointer the hit area is 48 x 48, added invisibly. `default`
 * is orange: at most one per view. `solid` is the high-contrast fill (foreground on background)
 * for a main action where the view's orange is already used (the site's sticky header button).
 * `link` is never orange. Disabled controls are not faded (faded
 * text drops under 4.5:1); they turn muted.
 */
export const buttonVariants = cva(
  [
    'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-transparent text-label transition-colors',
    'disabled:pointer-events-none disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none',
    touchHit,
    focusRing,
    controlIcon,
  ],
  {
    variants: {
      variant: {
        default:
          'border-primary-edge bg-primary text-primary-foreground hover:border-primary-hover hover:bg-primary-hover',
        solid: 'border-foreground bg-foreground text-background hover:bg-foreground/90',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-accent',
        outline: 'border-border bg-card text-foreground shadow-xs hover:bg-accent',
        ghost:
          'text-foreground hover:bg-accent hover:text-accent-foreground disabled:border-transparent disabled:bg-transparent',
        destructive:
          'border-destructive bg-destructive text-destructive-foreground hover:bg-destructive/90',
        link: [
          'h-auto px-0 text-foreground disabled:border-transparent disabled:bg-transparent',
          textLink,
        ],
      },
      size: {
        sm: 'h-control-sm gap-1.5 px-3',
        default: 'h-control px-4',
        lg: 'h-control-lg px-6',
        icon: 'size-control-icon',
        'icon-sm': 'size-control-icon-sm',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      data-variant={variant ?? 'default'}
      data-size={size ?? 'default'}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
