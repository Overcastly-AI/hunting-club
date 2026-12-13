import { Fragment, type HTMLAttributes, type ReactNode } from 'react';
import { cn } from '../lib/utils';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './table';

// DataTable's frame without TanStack Table: the column metadata, the cells' classes and the phone's
// stacked row, which DataTable fills with a table's rows and DataTableShape with placeholders, so
// a page's loading placeholder has the table's own rows (and loads none of the table's code).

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

/** Where a column's cells go when the rows stack (`line` unless it says). */
export const stackPlace = (meta: DataTableColumnMeta | undefined) => meta?.stack ?? 'line';

/** A pinned cell (`pin`): its row's fill over the Card's, so nothing scrolls through it. */
const pinCell =
  'sticky right-0 z-[1] bg-card group-hover/row:bg-accent group-data-hot/row:bg-accent group-data-[state=selected]/row:bg-muted';

/** A column's header cell classes. */
export const headClass = (meta: DataTableColumnMeta | undefined) =>
  cn(
    meta?.numeric && 'text-right',
    meta?.fit && 'w-px pr-2 pl-0',
    meta?.pin && 'sticky right-0 z-[1] bg-card',
  );

/** A column's body cell classes. */
export const cellClass = (meta: DataTableColumnMeta | undefined) =>
  cn(
    meta?.numeric && 'text-right tabular-nums',
    meta?.fit && 'w-px pr-2 pl-0',
    meta?.pin && pinCell,
  );

/** The DataTable's own box: the filter (when it has one) over the rows. */
export const DATA_TABLE_FRAME = 'flex min-w-0 flex-col gap-3';

/** The stacked rows' list. */
export const STACK_LIST = 'm-0 list-none p-0';

/** Props a page puts on one row: hover and pointer handlers, `data-*` states. */
export type DataTableRowProps = HTMLAttributes<HTMLElement> & { [data: `data-${string}`]: unknown };

/** A stacked row's second line: its muted parts, joined by `separator`, then its badges. */
function StackRowLine(props: {
  line: readonly ReactNode[];
  badges: readonly ReactNode[];
  separator?: ReactNode;
}) {
  const { line, badges, separator } = props;
  return (
    <div className="col-span-2 flex min-w-0 items-center gap-2">
      {line.length ? (
        <p className="m-0 min-w-0 truncate text-small text-muted-foreground">
          {line.map((cell, i) => (
            <Fragment key={i}>
              {i ? separator : null}
              {cell}
            </Fragment>
          ))}
        </p>
      ) : null}
      {badges.map((cell, i) => (
        <div key={i} className="flex shrink-0 items-center">
          {cell}
        </div>
      ))}
    </div>
  );
}

/**
 * One row stacked on a phone (redesign spec 6.6): 48 or taller, its name (`top`) with `end` at
 * the right of that top row, under it a 13 muted `line` (its parts joined by `separator`) with
 * the `badges` after it, a hairline under it.
 */
export function StackRow(
  props: DataTableRowProps & {
    top: readonly ReactNode[];
    end: readonly ReactNode[];
    line: readonly ReactNode[];
    badges: readonly ReactNode[];
    separator?: ReactNode;
  },
) {
  const { top, end, line, badges, separator, className, ...li } = props;
  return (
    <li
      data-slot="data-table-row"
      {...li}
      className={cn(
        'grid min-h-hit grid-cols-[minmax(0,1fr)_auto] content-center items-center gap-x-3 gap-y-0.5 border-b border-border px-4 py-2 transition-colors last:border-b-0 hover:bg-accent data-[state=selected]:bg-muted',
        className,
      )}
    >
      <div className="min-w-0">
        {top.map((cell, i) => (
          <div key={i} className="min-w-0 truncate">
            {cell}
          </div>
        ))}
      </div>
      {/* The top row's right end: the actions stay beside the name. */}
      <div className="flex shrink-0 items-center gap-1 justify-self-end">
        {end.map((cell, i) => (
          <Fragment key={i}>{cell}</Fragment>
        ))}
      </div>
      {line.length || badges.length ? (
        <StackRowLine line={line} badges={badges} separator={separator} />
      ) : null}
    </li>
  );
}

/** A column of a DataTableShape: its header's place, its metadata and each row's placeholder. */
export interface DataTableShapeColumn {
  head: ReactNode;
  meta?: DataTableColumnMeta | undefined;
  cell: ReactNode;
}

/**
 * A DataTable's place while its rows load: the same frame with `rows` rows of each column's
 * placeholder, stacked on a phone and a table beside the sidebar, chosen by CSS (the tab bar's
 * layout, DATA_TABLE_STACK_MEDIA, is the one the `docked:` variant is not), so it draws before
 * any script has run. A stacked row's line is one placeholder (its parts' words are not known).
 */
export function DataTableShape(props: { columns: readonly DataTableShapeColumn[]; rows: number }) {
  const { columns } = props;
  const rows = Array.from({ length: props.rows }, (_, i) => i);
  const at = (place: NonNullable<DataTableColumnMeta['stack']>) =>
    columns.filter((c) => stackPlace(c.meta) === place).map((c) => c.cell);
  return (
    <div data-slot="data-table" data-shape="data-table" aria-hidden className={DATA_TABLE_FRAME}>
      <ul data-slot="data-table-stack" className={cn(STACK_LIST, 'docked:hidden')}>
        {rows.map((i) => (
          <StackRow
            key={i}
            className="hover:bg-transparent"
            top={at('title')}
            end={at('end')}
            line={at('line').slice(0, 1)}
            badges={at('badge')}
          />
        ))}
      </ul>
      <div className="hidden docked:block">
        <Table>
          {/* As the table's own (its name for screen readers), which takes a pixel. */}
          <TableCaption className="sr-only" />
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {columns.map((c, i) => (
                <TableHead key={i} className={headClass(c.meta)}>
                  {c.head}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((i) => (
              <TableRow key={i} className="hover:bg-transparent">
                {columns.map((c, j) => (
                  <TableCell key={j} className={cellClass(c.meta)}>
                    {c.cell}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
