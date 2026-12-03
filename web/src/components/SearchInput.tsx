import { Input } from '@huntclub/ui/components/input';
import { cn } from '@huntclub/ui/lib/utils';
import { Search } from 'lucide-react';
import type { ComponentProps } from 'react';

/**
 * A list's filter (redesign spec 6.6): an Input with the Search icon at its start, named by
 * `label`, which is also its placeholder ("Filter stands", "Find a member").
 */
export function SearchInput({
  label,
  className,
  wrapperClassName,
  ...props
}: Omit<ComponentProps<typeof Input>, 'type' | 'placeholder' | 'aria-label'> & { label: string }) {
  return (
    <span className={cn('relative inline-flex max-w-full', wrapperClassName)}>
      <Input
        type="search"
        aria-label={label}
        placeholder={label}
        wrapperClassName="w-full"
        className={cn('pl-9', className)}
        {...props}
      />
      <Search
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 z-[2] size-4 -translate-y-1/2 text-muted-foreground"
      />
    </span>
  );
}
