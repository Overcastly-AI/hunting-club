import { Label as LabelPrimitive } from 'radix-ui';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { labelText } from '../lib/styles';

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
