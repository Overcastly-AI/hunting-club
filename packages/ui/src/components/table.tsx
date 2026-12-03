import type { ComponentProps } from 'react';
import { cn } from '../lib/utils';

/**
 * Table (redesign spec 5): header 36 (13/500 muted), rows 44 on desktop and 48 on touch, 1 px
 * hairlines, cells 12 from the side (the first 16). The selected row is `--muted`, never orange.
 */
export function Table({ className, ...props }: ComponentProps<'table'>) {
  return (
    <div data-slot="table-container" className="relative w-full overflow-x-auto">
      <table
        data-slot="table"
        className={cn('w-full caption-bottom text-body', className)}
        {...props}
      />
    </div>
  );
}

export function TableHeader({ className, ...props }: ComponentProps<'thead'>) {
  return <thead data-slot="table-header" className={cn('[&_tr]:border-b', className)} {...props} />;
}

export function TableBody({ className, ...props }: ComponentProps<'tbody'>) {
  return (
    <tbody
      data-slot="table-body"
      className={cn('[&_tr:last-child]:border-0', className)}
      {...props}
    />
  );
}

export function TableFooter({ className, ...props }: ComponentProps<'tfoot'>) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn('border-t bg-muted font-medium [&>tr]:last:border-b-0', className)}
      {...props}
    />
  );
}

export function TableRow({ className, ...props }: ComponentProps<'tr'>) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        'h-table-row border-b border-border transition-colors hover:bg-accent data-[state=selected]:bg-muted',
        className,
      )}
      {...props}
    />
  );
}

const cellSides = 'px-3 first:pl-4 last:pr-4';

export function TableHead({ className, ...props }: ComponentProps<'th'>) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        'h-table-head whitespace-nowrap text-left align-middle text-table-head text-muted-foreground',
        cellSides,
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: ComponentProps<'td'>) {
  return (
    <td
      data-slot="table-cell"
      className={cn('align-middle whitespace-nowrap', cellSides, className)}
      {...props}
    />
  );
}

export function TableCaption({ className, ...props }: ComponentProps<'caption'>) {
  return (
    <caption
      data-slot="table-caption"
      className={cn('mt-4 text-small text-muted-foreground', className)}
      {...props}
    />
  );
}
