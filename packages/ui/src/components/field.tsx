import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { Label } from './label';

/**
 * A form field: label, control, help and error, stacked (shadcn Field). 8 between the label
 * and the control. The error is announced and says what is wrong and how to fix it.
 */
export function Field({
  className,
  orientation = 'vertical',
  ...props
}: ComponentProps<'div'> & { orientation?: 'vertical' | 'horizontal' }) {
  return (
    <div
      role="group"
      data-slot="field"
      data-orientation={orientation}
      className={cn(
        'group/field flex w-full gap-2 data-[invalid=true]:text-destructive',
        orientation === 'vertical' ? 'flex-col' : 'touch:min-h-hit flex-row items-center',
        className,
      )}
      {...props}
    />
  );
}

export function FieldSet({ className, ...props }: ComponentProps<'fieldset'>) {
  return (
    <fieldset
      data-slot="field-set"
      className={cn('m-0 flex min-w-0 flex-col gap-4 border-0 p-0', className)}
      {...props}
    />
  );
}

export function FieldLegend({ className, ...props }: ComponentProps<'legend'>) {
  return (
    <legend data-slot="field-legend" className={cn('mb-1 text-title', className)} {...props} />
  );
}

export function FieldGroup({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div data-slot="field-group" className={cn('flex flex-col gap-6', className)} {...props} />
  );
}

export function FieldLabel({ className, ...props }: ComponentProps<typeof Label>) {
  return <Label data-slot="field-label" className={cn('w-fit', className)} {...props} />;
}

export function FieldDescription({ className, ...props }: ComponentProps<'p'>) {
  return (
    <p
      data-slot="field-description"
      className={cn('m-0 text-small text-muted-foreground', className)}
      {...props}
    />
  );
}

export function FieldError({ className, children, ...props }: ComponentProps<'p'>) {
  if (!children) return null;
  return (
    <p
      role="alert"
      data-slot="field-error"
      className={cn('m-0 text-small text-destructive', className)}
      {...props}
    >
      {children}
    </p>
  );
}
