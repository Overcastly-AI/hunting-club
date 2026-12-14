import { TAB_BAR_MEDIA } from '@huntclub/design';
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
import { useState, type ReactNode } from 'react';
import { useMediaQuery } from '../hooks/use-media-query';
import { cn } from '../lib/utils';
import {
  DATA_TABLE_FRAME,
  type DataTableColumnMeta,
  type DataTableRowProps,
} from './data-table-frame';
import { stackedRows, tableRows } from './data-table-rows';
import { Input } from './input';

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

/** The TanStack table a DataTable draws, sorted by its headers and filtered on one column. */
function useDataTable<TData extends RowData>({
  columns,
  data,
  filterColumn,
  filter,
  initialSorting,
  getRowId,
}: {
  columns: DataTableColumn<TData>[];
  data: readonly TData[];
  filterColumn?: string;
  filter: string;
  initialSorting: SortingState;
  getRowId?: (row: TData) => string;
}) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  return useTable({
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
}

/** What a DataTable takes: its columns and rows, its name, its filter and its rows' own props. */
interface DataTableProps<TData extends RowData> {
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
}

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
}: DataTableProps<TData>) {
  const [ownFilter, setOwnFilter] = useState('');
  const filter = filterValue ?? ownFilter;
  const stacked = useMediaQuery(DATA_TABLE_STACK_MEDIA);
  const table = useDataTable({ columns, data, filterColumn, filter, initialSorting, getRowId });
  const view = { table, caption, empty, selectedRowId, rowProps };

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
      {stacked ? stackedRows(view) : tableRows({ ...view, width: columns.length })}
    </div>
  );
}
