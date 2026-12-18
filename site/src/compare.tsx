// A comparison table, drawn the same way wherever the site compares: the plans on /pricing, and
// the kinds of tool on the home page. Its name is the section's heading (aria-labelledby), so the
// words show once. `stack` lays each row out as a short list on a phone, where four columns
// would not fit: every value then carries its column's name.
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@huntclub/ui/components/table';
import { cn } from '@huntclub/ui/lib/utils';
import { Check, Minus } from 'lucide-react';

/** A cell: a tick and "Yes", a dash and "No", or a few words. */
export type PlanValue = 'yes' | 'no' | (string & {});

export interface CompareRow {
  readonly feature: string;
  /** One per column, in the columns' order. */
  readonly values: readonly PlanValue[];
}

export interface CompareGroup {
  /** The group's heading row; absent for a table of one group. */
  readonly group?: string;
  readonly rows: readonly CompareRow[];
}

function Value(props: { value: PlanValue }) {
  if (props.value === 'yes') {
    return (
      <span className="inline-flex items-center gap-2">
        <Check aria-hidden="true" className="size-4 shrink-0" />
        Yes
      </span>
    );
  }
  if (props.value === 'no') {
    return (
      <span className="inline-flex items-center gap-2 text-muted-foreground">
        <Minus aria-hidden="true" className="size-4 shrink-0" />
        No
      </span>
    );
  }
  return <>{props.value}</>;
}

/** Classes that stack a row on a phone (below `sm`), and leave the table alone from `sm` up. */
const STACK = {
  table: 'max-sm:block',
  head: 'max-sm:sr-only',
  body: 'max-sm:block',
  row: 'max-sm:grid max-sm:h-auto max-sm:gap-2 max-sm:py-4',
  rowHead: 'max-sm:p-0 max-sm:first:pl-0 max-sm:text-title',
  cell: 'max-sm:grid max-sm:grid-cols-[9rem_1fr] max-sm:gap-3 max-sm:p-0',
} as const;

const none = { table: '', head: '', body: '', row: '', rowHead: '', cell: '' } as const;

interface CompareProps {
  /** The id of the heading that names the table. */
  labelledBy: string;
  /** The first column's heading (what each row is). */
  first: string;
  columns: readonly string[];
  groups: readonly CompareGroup[];
  /** Each value column's width (a class on its <col>). */
  columnWidth?: string;
  stack?: boolean;
  className?: string;
}

/** One row: what it is, then a value per column. */
function Row(props: { row: CompareRow; columns: readonly string[]; stack: boolean }) {
  const stack = props.stack ? STACK : none;
  return (
    <TableRow className={cn('hover:bg-transparent', stack.row)}>
      <TableHead
        scope="row"
        className={cn('py-3 text-body whitespace-normal text-foreground', stack.rowHead)}
      >
        {props.row.feature}
      </TableHead>
      {props.row.values.map((value, i) => (
        <TableCell
          key={props.columns[i]}
          className={cn('py-3 align-top whitespace-normal', stack.cell)}
        >
          {props.stack ? (
            // The column's name beside the value on a phone; gone from `sm` up, where the
            // table's own column heading names it.
            <span className="text-muted-foreground sm:hidden">{props.columns[i]}</span>
          ) : null}
          <Value value={value} />
        </TableCell>
      ))}
    </TableRow>
  );
}

/** A group of rows, under its heading row when it has one. */
function Group(props: { part: CompareGroup; columns: readonly string[]; stack: boolean }) {
  const { part, columns } = props;
  return (
    <TableBody className={props.stack ? STACK.body : undefined}>
      {part.group ? (
        <TableRow className="bg-muted hover:bg-muted">
          <TableHead scope="colgroup" colSpan={columns.length + 1} className="text-section-head">
            {part.group}
          </TableHead>
        </TableRow>
      ) : null}
      {part.rows.map((row) => (
        <Row key={row.feature} row={row} columns={columns} stack={props.stack} />
      ))}
    </TableBody>
  );
}

export function CompareTable(props: CompareProps) {
  const stack = props.stack ? STACK : none;
  return (
    <Table
      aria-labelledby={props.labelledBy}
      className={cn('max-w-table table-fixed', stack.table, props.className)}
    >
      <colgroup>
        <col />
        {props.columns.map((column) => (
          <col key={column} className={props.columnWidth} />
        ))}
      </colgroup>
      <TableHeader className={stack.head}>
        <TableRow className="hover:bg-transparent">
          <TableHead scope="col">{props.first}</TableHead>
          {props.columns.map((column) => (
            <TableHead key={column} scope="col" className="whitespace-normal">
              {column}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      {props.groups.map((part, g) => (
        <Group
          key={part.group ?? g}
          part={part}
          columns={props.columns}
          stack={props.stack ?? false}
        />
      ))}
    </Table>
  );
}
