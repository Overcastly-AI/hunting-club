import { ChevronDown } from 'lucide-react';
import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';
import { FieldHit, fieldClasses } from './input';

/**
 * Select, on the native <select> (shadcn's NativeSelect). Not Radix Select: its list renders a
 * <style> element that the Content-Security-Policy (style-src 'self') blocks. The native list is
 * also the right one on phones (the system picker). Trigger sizes as Input.
 */
export function NativeSelect({
  className,
  wrapperClassName,
  ...props
}: ComponentProps<'select'> & { wrapperClassName?: string }) {
  return (
    <FieldHit className={cn('group/select', wrapperClassName)}>
      <select
        data-slot="native-select"
        className={cn(fieldClasses, 'cursor-pointer appearance-none pr-9', className)}
        {...props}
      />
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-3 z-[2] size-icon -translate-y-1/2 text-muted-foreground"
      />
    </FieldHit>
  );
}

export function NativeSelectOption(props: ComponentProps<'option'>) {
  return <option data-slot="native-select-option" {...props} />;
}

export function NativeSelectOptGroup(props: ComponentProps<'optgroup'>) {
  return <optgroup data-slot="native-select-optgroup" {...props} />;
}
