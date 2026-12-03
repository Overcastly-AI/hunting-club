import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { controlEdge, focusRing, invalidEdge } from '../lib/styles';

/** A multi-line field (at least 64 tall, so its own box is past the 48 hit area). */
export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex field-sizing-content min-h-16 w-full rounded-md px-3 py-2 text-field text-foreground disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground',
        controlEdge,
        invalidEdge,
        focusRing,
        className,
      )}
      {...props}
    />
  );
}
