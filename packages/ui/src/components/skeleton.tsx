import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';

/** A placeholder's fill: `--muted`, pulsing (still under reduced motion). */
export const skeletonFill = 'animate-pulse rounded-md bg-muted motion-reduce:animate-none';

/** A loading placeholder in `--muted` (still under reduced motion). */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div data-slot="skeleton" aria-hidden className={cn(skeletonFill, className)} {...props} />
  );
}
