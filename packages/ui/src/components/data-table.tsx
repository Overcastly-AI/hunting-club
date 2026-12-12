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
import { useState, type ReactNode } from 'react';
import { useMediaQuery } from '../hooks/use-media-query';
import { cn } from '../lib/utils';
import { Button } from './button';
import {
  cellClass,
  DATA_TABLE_FRAME,
  type DataTableColumnMeta,
  type DataTableRowProps,
  headClass,
  STACK_LIST,
  StackRow,
  stackPlace,
} from './data-table-frame';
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

/** No meta on a column until one sets it: typed, so the features carry its shape. */
const columnMeta: DataTableColumnMeta = {};

/** The table features every DataTable has: sorting and a text filter on one column. */
export const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  sortFns,
  filterFns,
  columnMeta,
});

export type DataTableColumn<TData extends RowData> = ColumnDef<typeof dataTableFeatures, TData>;

/** Where the rows stack: a phone held either way (the admin's tab bar layout). */
export const DATA_TABLE_STACK_MEDIA = TAB_BAR_MEDIA;

export type { DataTableColumnMeta, DataTableRowProps };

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
    data: data,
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
    <div data-slot="data-table" className={cn(DATA_TABLE_FRAME, className)}>
      {filterColumn && filterLabel && filterValue === undefined ? (
        <Input
          type="search"
          aria-label={filterLabel}
          placeholder={filterLabel}
          value={ownFilter}
          onChange={(e) => setOwnFilter(e.target.value)}
          wrapperClassName="max-w-hint"
          className="h-control-sm"
        />
      ) : null}
      {stacked ? (
        rows.length ? (
          <ul data-slot="data-table-stack" aria-label={caption} className={STACK_LIST}>
            {rows.map((row) => {
              const cells = row.getAllCells();
              const at = (place: NonNullable<DataTableColumnMeta['stack']>) =>
                cells.filter((c) => stackPlace(c.column.columnDef.meta) === place);
              const render = (list: typeof cells) =>
                list.map((cell) => <table.FlexRender key={cell.id} cell={cell} />);
              // A cell with no value (a stand in no area) has no part in the line, nor a separator.
              const line = at('line').filter((c) => isMetaPart(c.getValue()));
              return (
                <StackRow
                  key={row.id}
                  data-state={selected(row.id)}
                  {...rowProps?.(row.original)}
                  top={render(at('title'))}
                  end={render(at('end'))}
                  line={render(line)}
                  badges={render(at('badge'))}
                  separator={META_SEPARATOR}
                />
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
                      className={headClass(meta)}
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
                  {row.getAllCells().map((cell) => (
                    <TableCell key={cell.id} className={cellClass(cell.column.columnDef.meta)}>
                      <table.FlexRender cell={cell} />
                    </TableCell>
                  ))}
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
