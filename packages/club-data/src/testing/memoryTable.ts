/**
 * The one in-memory stand-in for the club table in unit tests (no DynamoDB Local): GetItem,
 * PutItem and DeleteItem with club-data's existence conditions, UpdateItem of `SET #a = :v` or
 * `REMOVE #a` under a condition of attribute tests and comparisons joined by AND and OR,
 * TransactWriteItems of puts, and a Query of one partition (of the table or of GSI1, with a
 * sort-key condition, order and Limit). Anything else fails the test, so a module that starts
 * using more is noticed. Counts the calls by kind.
 */
import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  type DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import { NOT_EXISTS, EXISTS } from '../db';
import { ATTR, GSI1 } from '../items';

type Item = Record<string, unknown>;

const idOf = (key: Item) => `${String(key[ATTR.PK])}|${String(key[ATTR.SK])}`;

export interface MemoryTable {
  readonly client: DynamoDBDocumentClient;
  readonly items: Map<string, Item>;
  readonly calls: {
    get: number;
    put: number;
    delete: number;
    update: number;
    query: number;
    transact: number;
  };
  /** Writes an item straight to the table (a record stored before the test). */
  store(item: Item): void;
  /**
   * Makes the next `count` commands (of `kind` only, if given) fail with `error` (a throttled or
   * unreachable table).
   */
  failNext(error: Error, count?: number, kind?: CommandKind): void;
}

type Items = Map<string, Item>;
type CommandKind = keyof MemoryTable['calls'];

const KINDS: [new (...args: never[]) => unknown, CommandKind][] = [
  [GetCommand, 'get'],
  [PutCommand, 'put'],
  [DeleteCommand, 'delete'],
  [UpdateCommand, 'update'],
  [QueryCommand, 'query'],
  [TransactWriteCommand, 'transact'],
];
/** Which of the table's calls `command` is. */
const kindOf = (command: unknown) => KINDS.find(([type]) => command instanceof type)?.[1];

/** `left op right` for one of DynamoDB's comparisons (=, <, <=, >, >=). */
function compares(op: string, left: string | number, right: string | number): boolean {
  const results: Record<string, boolean> = {
    '=': left === right,
    '<': left < right,
    '<=': left <= right,
    '>': left > right,
    '>=': left >= right,
  };
  return results[op] ?? false;
}

/** A condition's names and values (`#a`, `:v`). */
interface Expr {
  names: Record<string, string>;
  values: Record<string, unknown>;
}
const NO_EXPR: Expr = { names: {}, values: {} };

/** `text` split at each top-level ` AND ` or ` OR ` (`sep`), never inside parentheses. */
function splitTop(text: string, sep: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    depth += text[i] === '(' ? 1 : text[i] === ')' ? -1 : 0;
    if (depth === 0 && text.startsWith(sep, i)) {
      parts.push(text.slice(from, i));
      from = i + sep.length;
    }
  }
  return [...parts, text.slice(from)];
}

/** One test of a condition on `item` (none: no item): existence, or a comparison with a value. */
function atomHolds(part: string, item: Item | undefined, expr: Expr): boolean {
  if (part === EXISTS || part === NOT_EXISTS) return (item !== undefined) === (part === EXISTS);
  const exists = /^attribute_(not_)?exists\((#\w+)\)$/.exec(part);
  if (exists) return (item?.[expr.names[exists[2]!]!] === undefined) === Boolean(exists[1]);
  const compare = /^(#\w+) (=|<|<=|>|>=) (:\w+)$/.exec(part);
  if (!compare) throw new Error(`memoryTable: unsupported condition ${part}`);
  const [, name, op, value] = compare;
  const left = item?.[expr.names[name!]!] as string | number | undefined;
  return left !== undefined && compares(op!, left, expr.values[value!] as string | number);
}

/** Whether a condition (tests joined by AND and OR, parenthesised) holds for `item`. */
function conditionHolds(text: string, item: Item | undefined, expr: Expr): boolean {
  const any = splitTop(text.trim(), ' OR ');
  if (any.length > 1) return any.some((part) => conditionHolds(part, item, expr));
  const all = splitTop(text.trim(), ' AND ');
  if (all.length > 1) return all.every((part) => conditionHolds(part, item, expr));
  const atom = text.trim();
  return atom.startsWith('(') && atom.endsWith(')')
    ? conditionHolds(atom.slice(1, -1), item, expr)
    : atomHolds(atom, item, expr);
}

/** Whether a write's condition holds for the item now at `id`. */
function holds(items: Items, condition: string | undefined, id: string, expr = NO_EXPR) {
  return condition === undefined || conditionHolds(condition, items.get(id), expr);
}

/** An UpdateItem of `SET #a = :v, …` or `REMOVE #a, …` under its condition; returns ALL_NEW. */
function updateOne(items: Items, input: UpdateCommand['input']) {
  const id = idOf(input.Key!);
  const expr = {
    names: input.ExpressionAttributeNames ?? {},
    values: input.ExpressionAttributeValues ?? {},
  };
  if (!holds(items, input.ConditionExpression, id, expr)) throw conditionFailed();
  const clause = /^(SET|REMOVE) (.+)$/.exec(input.UpdateExpression ?? '');
  if (!clause) throw new Error(`memoryTable: unsupported update ${input.UpdateExpression}`);
  const next: Item = { ...(items.get(id) ?? input.Key!) };
  for (const part of clause[2]!.split(', ')) {
    const [name, value] = part.split(' = ');
    const attribute = expr.names[name!]!;
    if (clause[1] === 'SET') next[attribute] = expr.values[value!];
    else delete next[attribute];
  }
  items.set(id, next);
  return { Attributes: next };
}

const conditionFailed = () =>
  new ConditionalCheckFailedException({ message: 'condition', $metadata: {} });

/** Whether a sort key meets a key condition's sort part (`#sk = :v`, BETWEEN, begins_with...). */
function sortKeyHolds(sort: string, part: string, values: Record<string, unknown>): boolean {
  const value = (name: string) => String(values[name]);
  const begins = /^begins_with\(\S+, (:\w+)\)$/.exec(part);
  if (begins) return sort.startsWith(value(begins[1]!));
  const between = /^\S+ BETWEEN (:\w+) AND (:\w+)$/.exec(part);
  if (between) return sort >= value(between[1]!) && sort <= value(between[2]!);
  const compare = /^\S+ (=|<|<=|>|>=) (:\w+)$/.exec(part);
  if (!compare) throw new Error(`memoryTable: unsupported key condition ${part}`);
  return compares(compare[1]!, sort, value(compare[2]!));
}

/** DynamoDB's sort-key order (code units, never the locale's). */
const byteOrder = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * A Query of one partition (`#pk = :pk`), with a sort-key condition if any, in sort-key order
 * (reversed for ScanIndexForward false), up to Limit.
 */
function query(items: Items, input: QueryCommand['input']) {
  const pk = input.IndexName === GSI1 ? ATTR.GPK : ATTR.PK;
  const sk = input.IndexName === GSI1 ? ATTR.GSK : ATTR.SK;
  if (input.IndexName !== undefined && input.IndexName !== GSI1) {
    throw new Error(`memoryTable: unknown index ${input.IndexName}`);
  }
  const values = input.ExpressionAttributeValues ?? {};
  const [, sortPart] = (input.KeyConditionExpression ?? '').split(/ AND (.*)/s);
  const found = [...items.values()]
    .filter((item) => item[pk] === values[':pk'] && item[sk] !== undefined)
    .filter((item) => sortPart === undefined || sortKeyHolds(String(item[sk]), sortPart, values))
    .sort((a, b) => byteOrder(String(a[sk]), String(b[sk])));
  if (input.ScanIndexForward === false) found.reverse();
  const page = found.slice(0, input.Limit ?? found.length);
  return { Items: page, Count: page.length };
}

function transact(items: Items, input: TransactWriteCommand['input']) {
  const puts = (input.TransactItems ?? []).map((t) => {
    if (!t.Put) throw new Error('memoryTable: only puts in a transaction');
    return t.Put;
  });
  const reasons = puts.map((p) => ({
    Code: holds(items, p.ConditionExpression, idOf(p.Item!)) ? 'None' : 'ConditionalCheckFailed',
  }));
  if (reasons.some((r) => r.Code !== 'None')) {
    throw new TransactionCanceledException({
      message: 'cancelled',
      $metadata: {},
      CancellationReasons: reasons,
    });
  }
  for (const p of puts) items.set(idOf(p.Item!), p.Item!);
  return {};
}

/** A put or a delete of one item, under its condition. */
function writeOne(items: Items, id: string, condition: string | undefined, item?: Item) {
  if (!holds(items, condition, id)) throw conditionFailed();
  if (item) items.set(id, item);
  else items.delete(id);
  return {};
}

function run(items: Items, calls: MemoryTable['calls'], command: unknown): unknown {
  const kind = kindOf(command);
  if (!kind) throw new Error('memoryTable: unexpected command');
  calls[kind] += 1;
  if (command instanceof GetCommand) return { Item: items.get(idOf(command.input.Key!)) };
  if (command instanceof PutCommand) {
    const item = command.input.Item!;
    return writeOne(items, idOf(item), command.input.ConditionExpression, item);
  }
  if (command instanceof DeleteCommand) {
    return writeOne(items, idOf(command.input.Key!), command.input.ConditionExpression);
  }
  if (command instanceof UpdateCommand) return updateOne(items, command.input);
  if (command instanceof QueryCommand) return query(items, command.input);
  return transact(items, (command as TransactWriteCommand).input);
}

export function memoryTable(): MemoryTable {
  const items: Items = new Map();
  const calls = { get: 0, put: 0, delete: 0, update: 0, query: 0, transact: 0 };
  let failing: { error: Error; left: number; kind?: CommandKind } | undefined;
  const send = async (command: unknown): Promise<unknown> => {
    if (failing && failing.left > 0 && (!failing.kind || failing.kind === kindOf(command))) {
      failing.left -= 1;
      throw failing.error;
    }
    return run(items, calls, command);
  };
  return {
    client: { send } as unknown as DynamoDBDocumentClient,
    items,
    calls,
    store(item) {
      items.set(idOf(item), item);
    },
    failNext(error, count = 1, kind) {
      failing = { error, left: count, kind };
    },
  };
}
