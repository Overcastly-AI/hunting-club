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
import { cn } from '../lib/utils';
import { Button } from './button';
import { Input } from './input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './table';

/** The table features every DataTable has: sorting and a text filter on one column. */
export const dataTableFeatures = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  sortedRowModel: createSortedRowModel(),
  filteredRowModel: createFilteredRowModel(),
  sortFns,
  filterFns,
});

export type DataTableColumn<TData extends RowData> = ColumnDef<typeof dataTableFeatures, TData>;

/**
 * DataTable (redesign spec 5): the Table on TanStack Table, with sortable headers and an
 * optional filter Input above it. The selected row is `--muted`, never orange.
 */
export function DataTable<TData extends RowData>({
  columns,
  data,
  filterColumn,
  filterLabel,
  empty,
  className,
  selectedRowId,
  getRowId,
}: {
  columns: DataTableColumn<TData>[];
  data: TData[];
  /** The column the filter Input searches (no filter without it). */
  filterColumn?: string;
  /** The filter Input's accessible name and placeholder, e.g. "Filter stands". */
  filterLabel?: string;
  /** Shown in place of rows when there are none (or none match). */
  empty?: ReactNode;
  className?: string;
  selectedRowId?: string;
  getRowId?: (row: TData) => string;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [filter, setFilter] = useState('');
  const table = useTable({
    features: dataTableFeatures,
    columns,
    data,
    ...(getRowId ? { getRowId: (row: TData) => getRowId(row) } : {}),
    state: {
      sorting,
      columnFilters: filterColumn && filter ? [{ id: filterColumn, value: filter }] : [],
    },
    onSortingChange: setSorting,
  });
  const rows = table.getRowModel().rows;

  return (
    <div data-slot="data-table" className={cn('flex flex-col gap-3', className)}>
      {filterColumn ? (
        <Input
          type="search"
          aria-label={filterLabel}
          placeholder={filterLabel}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          wrapperClassName="max-w-xs"
          className="h-control-sm"
        />
      ) : null}
      <Table>
        <TableHeader>
          {table.getHeaderGroups().map((group) => (
            <TableRow key={group.id} className="hover:bg-transparent">
              {group.headers.map((header) => {
                const sorted = header.column.getIsSorted();
                const label = header.isPlaceholder ? null : <table.FlexRender header={header} />;
                return (
                  <TableHead
                    key={header.id}
                    aria-sort={
                      sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined
                    }
                  >
                    {header.column.getCanSort() && !header.isPlaceholder ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="-ml-3 h-control-sm text-table-head text-muted-foreground"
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
              <TableRow key={row.id} data-state={row.id === selectedRowId ? 'selected' : undefined}>
                {row.getAllCells().map((cell) => (
                  <TableCell key={cell.id}>
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={columns.length}
                className="h-24 text-center text-muted-foreground"
              >
                {empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
