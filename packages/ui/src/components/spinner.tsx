import { LoaderCircle } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';

/**
 * Spinner (shadcn): a turning circle inside a busy control, beside the word that says what is
 * happening ("Saving…"). Decorative; the word carries the meaning. Still under reduced motion.
 */
export function Spinner({ className, ...props }: ComponentProps<typeof LoaderCircle>) {
  return (
    <LoaderCircle
      data-slot="spinner"
      aria-hidden
      className={cn('animate-spin motion-reduce:animate-none', className)}
      {...props}
    />
  );
}
