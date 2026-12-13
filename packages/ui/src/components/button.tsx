import { cva, type VariantProps } from 'class-variance-authority';
import * as Slot from 'radix-ui/slot';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { controlIcon, focusRing, textLink, touchHit } from '../lib/styles';

/**
 * Button (redesign spec 3 and 5). Drawn 36 tall on desktop (`sm` 32, `lg` 40, `icon` 36 square);
 * on touch every size is drawn at least 48 tall, and an icon button 48 square (the design's
 * `webControlSize`: UI review 2026-12-09 measured Add stand, row Actions and Show more at 36), and
 * on touch the hit area is 48 x 48 too. A `link` is words in a line and keeps its
 * height. `default`
 * is orange: at most one per view. `solid` is the high-contrast fill (foreground on background)
 * for a main action where the view's orange is already used (the site's sticky header button).
 * `link` is never orange. Disabled controls are not faded (faded
 * text drops under 4.5:1); they turn muted.
 */
export const buttonVariants = cva(
  [
    'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md border border-transparent text-label transition-colors',
    'disabled:pointer-events-none disabled:border-border disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none',
    // The touch floor (WEB_TOUCH_FLOOR_CONTROLS): a 48 px box on a phone or tablet.
    'touch:min-h-hit',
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
          'h-auto touch:min-h-0 px-0 text-foreground disabled:border-transparent disabled:bg-transparent',
          textLink,
        ],
      },
      size: {
        sm: 'h-control-sm gap-1.5 px-3',
        default: 'h-control px-4',
        lg: 'h-control-lg px-6',
        icon: 'size-control-icon touch:min-w-hit',
        'icon-sm': 'size-control-icon-sm touch:min-w-hit',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

/**
 * The skip link to the page's main content (the admin and the public site): unseen until it has
 * keyboard focus, then an outline Button over the page's top left corner, 48 tall on touch.
 */
export const skipLinkClass = cn(
  buttonVariants({ variant: 'outline' }),
  'sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-50',
);

export type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & { asChild?: boolean };

/**
 * A native button is `type="button"` unless it says `type="submit"`: HTML's default is submit, so a
 * Back or Resend inside a form would also send the form (the sign-in's "Use another email" did).
 * With `asChild` the child keeps its own type (an `<a>` has none).
 */
export function Button({ className, variant, size, asChild = false, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      data-variant={variant ?? 'default'}
      data-size={size ?? 'default'}
      className={cn(buttonVariants({ variant, size }), className)}
      type={asChild ? type : (type ?? 'button')}
      {...props}
    />
  );
}
