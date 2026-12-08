import { isMetaPart, META_SEPARATOR, TAB_BAR_MEDIA } from '@huntclub/design';
import {
  columnFilteringFeature,
  createFilteredRowModel,
  createSortedRowModel,
  filterFns,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
  type SortingState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { Fragment, useState, type HTMLAttributes, type ReactNode } from 'react';
import { useMediaQuery } from '../hooks/use-media-query';
import { cn } from '../lib/utils';
import { Button } from './button';
import { Input } from './input';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './table';

/** What a column says about its cells, beside TanStack's own column definition. */
export interface DataTableColumnMeta {
  /**
   * Where the cell goes when the rows stack on a phone (redesign spec 6.6): the row's name
   * (`title`), the muted second line under it (`line`, the default), after that line on the same
   * row (`badge`: a status Badge), the top row's right end (`end`: the actions, a role Badge),
   * or nowhere (`none`).
   */
  stack?: 'title' | 'line' | 'badge' | 'end' | 'none';
  /** A count, an acreage or an amount: right-aligned, tabular figures. */
  numeric?: boolean;
  /** As narrow as its content (the actions column). */
  fit?: boolean;
  /**
   * Held at the right edge while a table wider than its pane scrolls sideways (the actions of a
   * table in a Card), on the Card's surface and its row's hover, lit and selected fills.
   */
  pin?: boolean;
}

/** A pinned cell (`pin`): its row's fill over the Card's, so nothing scrolls through it. */
const pinCell =
  'sticky right-0 z-[1] bg-card group-hover/row:bg-accent group-data-hot/row:bg-accent group-data-[state=selected]/row:bg-muted';

/** The table features every DataTable has: sorting and a text filter on one column. */
export const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  sortFns,
  filterFns,
  columnMeta: {} as DataTableColumnMeta,
});

export type DataTableColumn<TData extends RowData> = ColumnDef<typeof dataTableFeatures, TData>;

/** Where the rows stack: a phone held either way (the admin's tab bar layout). */
export const DATA_TABLE_STACK_MEDIA = TAB_BAR_MEDIA;

/** Props a page puts on one row: hover and pointer handlers, `data-*` states. */
export type DataTableRowProps = HTMLAttributes<HTMLElement> & { [data: `data-${string}`]: unknown };

/**
 * DataTable (redesign spec 5 and 6.6): the Table on TanStack Table, with sortable headers and a
 * filter, either its own Input above it (`filterLabel`) or the page's (`filterValue`, e.g. in a
 * Card's header). The selected row is `--muted`, never orange. On a phone the rows stack: each is
 * 48 or taller, its name with the actions at the right of that top row, under it a 13 muted line
 * of the other cells with a status Badge after it, hairlines between. `caption` names the table, its scroll region (or the list) for
 * screen readers.
 */
export function DataTable<TData extends RowData>({
  columns,
  data,
  caption,
  filterColumn,
  filterLabel,
  filterValue,
  initialSorting = [],
  empty,
  className,
  selectedRowId,
  getRowId,
  rowProps,
}: {
  columns: DataTableColumn<TData>[];
  data: readonly TData[];
  /** The table's accessible name (a visually hidden caption). */
  caption: string;
  /** The column the filter searches (no filter without it). */
  filterColumn?: string;
  /** Draws the filter Input above the table, named and labelled with this ("Filter stands"). */
  filterLabel?: string;
  /** The filter's words from the page's own Input (instead of `filterLabel`'s). */
  filterValue?: string;
  initialSorting?: SortingState;
  /** Shown in place of rows when there are none (or none match). */
  empty?: ReactNode;
  className?: string;
  selectedRowId?: string | null;
  getRowId?: (row: TData) => string;
  rowProps?: (row: TData) => DataTableRowProps;
}) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [ownFilter, setOwnFilter] = useState('');
  const filter = filterValue ?? ownFilter;
  const stacked = useMediaQuery(DATA_TABLE_STACK_MEDIA);
  const table = useTable({
    features: dataTableFeatures,
    columns,
    data: data as TData[],
    ...(getRowId ? { getRowId: (row: TData) => getRowId(row) } : {}),
    state: {
      sorting,
      columnFilters: filterColumn && filter ? [{ id: filterColumn, value: filter }] : [],
    },
    onSortingChange: setSorting,
  });
  const rows = table.getRowModel().rows;
  const selected = (id: string) => (id === selectedRowId ? 'selected' : undefined);
  // A table row's own props, grouped so a pinned cell takes the row's fill (`pinCell`).
  const own = (data: TData) => {
    const props = rowProps?.(data);
    return { ...props, className: cn('group/row', props?.className) };
  };

  return (
    <div data-slot="data-table" className={cn('flex min-w-0 flex-col gap-3', className)}>
      {filterColumn && filterLabel && filterValue === undefined ? (
        <Input
          type="search"
          aria-label={filterLabel}
          placeholder={filterLabel}
          value={ownFilter}
          onChange={(e) => setOwnFilter(e.target.value)}
          wrapperClassName="max-w-xs"
          className="h-control-sm"
        />
      ) : null}
      {stacked ? (
        rows.length ? (
          <ul data-slot="data-table-stack" aria-label={caption} className="m-0 list-none p-0">
            {rows.map((row) => {
              const cells = row.getAllCells();
              const at = (place: NonNullable<DataTableColumnMeta['stack']>) =>
                cells.filter((c) => (c.column.columnDef.meta?.stack ?? 'line') === place);
              // A cell with no value (a stand in no area) has no part in the line, nor a separator.
              const line = at('line').filter((c) => isMetaPart(c.getValue()));
              const badges = at('badge');
              const own = rowProps?.(row.original);
              return (
                <li
                  key={row.id}
                  data-slot="data-table-row"
                  data-state={selected(row.id)}
                  {...own}
                  className={cn(
                    'grid min-h-hit grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 gap-y-0.5 border-b border-border px-4 py-2 transition-colors last:border-b-0 hover:bg-accent data-[state=selected]:bg-muted',
                    own?.className,
                  )}
                >
                  <div className="min-w-0">
                    {at('title').map((cell) => (
                      <div key={cell.id} className="min-w-0 truncate">
                        <table.FlexRender cell={cell} />
                      </div>
                    ))}
                  </div>
                  {/* The top row's right end: the actions stay beside the name. */}
                  <div className="flex shrink-0 items-center gap-1 justify-self-end">
                    {at('end').map((cell) => (
                      <Fragment key={cell.id}>
                        <table.FlexRender cell={cell} />
                      </Fragment>
                    ))}
                  </div>
                  {line.length || badges.length ? (
                    <div className="col-span-2 flex min-w-0 items-center gap-2">
                      {line.length ? (
                        <p className="m-0 min-w-0 truncate text-small text-muted-foreground">
                          {line.map((cell, i) => (
                            <Fragment key={cell.id}>
                              {i ? META_SEPARATOR : null}
                              <table.FlexRender cell={cell} />
                            </Fragment>
                          ))}
                        </p>
                      ) : null}
                      {badges.map((cell) => (
                        <div key={cell.id} className="flex shrink-0 items-center">
                          <table.FlexRender cell={cell} />
                        </div>
                      ))}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="px-4 py-6 text-center text-muted-foreground">{empty}</div>
        )
      ) : (
        <Table scrollLabel={caption}>
          <TableCaption className="sr-only">{caption}</TableCaption>
          <TableHeader>
            {table.getHeaderGroups().map((group) => (
              <TableRow key={group.id} className="hover:bg-transparent">
                {group.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  const meta = header.column.columnDef.meta;
                  const label = header.isPlaceholder ? null : <table.FlexRender header={header} />;
                  return (
                    <TableHead
                      key={header.id}
                      className={cn(
                        meta?.numeric && 'text-right',
                        meta?.fit && 'w-px pr-2 pl-0',
                        meta?.pin && 'sticky right-0 z-[1] bg-card',
                      )}
                      aria-sort={
                        sorted === 'asc'
                          ? 'ascending'
                          : sorted === 'desc'
                            ? 'descending'
                            : undefined
                      }
                    >
                      {header.column.getCanSort() && !header.isPlaceholder ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          className={cn(
                            'h-control-sm text-table-head text-muted-foreground',
                            meta?.numeric ? '-mr-3 flex-row-reverse' : '-ml-3',
                          )}
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {label}
                          {sorted === 'asc' ? (
                            <ArrowUp />
                          ) : sorted === 'desc' ? (
                            <ArrowDown />
                          ) : (
                            <ArrowUpDown />
                          )}
                        </Button>
                      ) : (
                        label
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {rows.length ? (
              rows.map((row) => (
                <TableRow key={row.id} data-state={selected(row.id)} {...own(row.original)}>
                  {row.getAllCells().map((cell) => {
                    const meta = cell.column.columnDef.meta;
                    return (
                      <TableCell
                        key={cell.id}
                        className={cn(
                          meta?.numeric && 'text-right tabular-nums',
                          meta?.fit && 'w-px pr-2 pl-0',
                          meta?.pin && pinCell,
                        )}
                      >
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))
            ) : (
              <TableRow className="hover:bg-transparent">
                <TableCell
                  colSpan={columns.length}
                  className="py-6 text-center whitespace-normal text-muted-foreground"
                >
                  {empty}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
