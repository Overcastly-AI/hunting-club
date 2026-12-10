import { Label as LabelPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';

/** A field label's words and layout (Label, and a choice's placeholder row). */
export const labelText = 'flex items-center gap-2 text-label select-none';

/** A field's label: 14/500 on desktop, 16 on touch. */
export function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        labelText,
        'peer-disabled:cursor-not-allowed group-data-[disabled=true]:pointer-events-none',
        className,
      )}
      {...props}
    />
  );
}
