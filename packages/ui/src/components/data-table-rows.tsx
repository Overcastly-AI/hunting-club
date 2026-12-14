import { isMetaPart, META_SEPARATOR } from '@huntclub/design';
import { useTable, type RowData } from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../lib/utils';
import type { dataTableFeatures } from './data-table';
import { Button } from './button';
import {
  cellClass,
  type DataTableColumnMeta,
  type DataTableRowProps,
  headClass,
  STACK_LIST,
  StackRow,
  stackPlace,
} from './data-table-frame';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './table';

/** DataTable's two layouts, drawn from one TanStack table: rows stacked on a phone, a table elsewhere. */

export type DataTableInstance<TData extends RowData> = ReturnType<
  typeof useTable<typeof dataTableFeatures, TData>
>;

/** What both layouts draw from: the table, its name, the empty state and the rows' own props. */
export interface DataTableView<TData extends RowData> {
  table: DataTableInstance<TData>;
  caption: string;
  empty?: ReactNode;
  selectedRowId?: string | null;
  rowProps?: (row: TData) => DataTableRowProps;
}

/** The phone layout: each row a StackRow, its cells placed by their column's `stack`. */
export function stackedRows<TData extends RowData>({
  table,
  caption,
  empty,
  selectedRowId,
  rowProps,
}: DataTableView<TData>) {
  const rows = table.getRowModel().rows;
  if (!rows.length) {
    return <div className="px-4 py-6 text-center text-muted-foreground">{empty}</div>;
  }
  return (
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
            data-state={row.id === selectedRowId ? 'selected' : undefined}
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
  );
}

/** A header's sort state, as `aria-sort` names it. */
function ariaSort(sorted: false | 'asc' | 'desc') {
  return sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined;
}

/** The header row of the table layout: a sortable column's label is a ghost Button with its arrow. */
function headerRows<TData extends RowData>(table: DataTableInstance<TData>) {
  return table.getHeaderGroups().map((group) => (
    <TableRow key={group.id} className="hover:bg-transparent">
      {group.headers.map((header) => {
        const sorted = header.column.getIsSorted();
        const meta = header.column.columnDef.meta;
        const label = header.isPlaceholder ? null : <table.FlexRender header={header} />;
        return (
          <TableHead key={header.id} className={headClass(meta)} aria-sort={ariaSort(sorted)}>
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
  ));
}

/** The table layout: a caption for screen readers, sortable headers, a row per item. */
export function tableRows<TData extends RowData>({
  table,
  caption,
  empty,
  selectedRowId,
  rowProps,
  width,
}: DataTableView<TData> & { width: number }) {
  const rows = table.getRowModel().rows;
  // A table row's own props, grouped so a pinned cell takes the row's fill (`pinCell`).
  const own = (data: TData) => {
    const props = rowProps?.(data);
    return { ...props, className: cn('group/row', props?.className) };
  };
  return (
    <Table scrollLabel={caption}>
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader>{headerRows(table)}</TableHeader>
      <TableBody>
        {rows.length ? (
          rows.map((row) => (
            <TableRow
              key={row.id}
              data-state={row.id === selectedRowId ? 'selected' : undefined}
              {...own(row.original)}
            >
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
              colSpan={width}
              className="py-6 text-center whitespace-normal text-muted-foreground"
            >
              {empty}
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
