import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';

/**
 * Alert (redesign spec 5; replaces Banner): padding 12, radius lg, an icon and words. Tones sit
 * on their own tint. `warning` is Ask for a Hand's wash: never red, never styled like 911.
 */
export const alertVariants = cva(
  'relative grid w-full grid-cols-[0_1fr] items-start gap-y-0.5 rounded-lg border p-3 text-body has-[>svg]:grid-cols-[var(--ui-icon)_1fr] has-[>svg]:gap-x-3 [&>svg]:size-icon [&>svg]:translate-y-0.5 [&>svg]:text-current',
  {
    variants: {
      variant: {
        default: 'border-border bg-card text-card-foreground',
        warning: 'border-transparent bg-warning-tint text-warning',
        destructive: 'border-transparent bg-destructive-tint text-destructive',
        info: 'border-transparent bg-info-tint text-info',
        success: 'border-transparent bg-success-tint text-success',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export function Alert({
  className,
  variant,
  ...props
}: ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="status"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

export function AlertTitle({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-title"
      className={cn('col-start-2 line-clamp-1 min-h-4 font-medium', className)}
      {...props}
    />
  );
}

/** The second line: the tone's text colour (each tone's text passes 4.5:1 on its tint). */
export function AlertDescription({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="alert-description"
      className={cn('col-start-2 grid justify-items-start gap-1 [&_p]:leading-relaxed', className)}
      {...props}
    />
  );
}
