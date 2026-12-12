/**
 * The one in-memory stand-in for the club table in unit tests (no DynamoDB Local): GetItem,
 * PutItem and DeleteItem with club-data's existence conditions, TransactWriteItems of puts, and a
 * Query of one partition (of the table or of GSI1, with a sort-key condition, order and Limit). Anything else fails the test, so a module that
 * starts using more is noticed. Counts the calls by kind.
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
} from '@aws-sdk/lib-dynamodb';
import { NOT_EXISTS, EXISTS } from '../db';
import { ATTR, GSI1 } from '../items';

type Item = Record<string, unknown>;

const idOf = (key: Item) => `${String(key[ATTR.PK])}|${String(key[ATTR.SK])}`;

export interface MemoryTable {
  readonly client: DynamoDBDocumentClient;
  readonly items: Map<string, Item>;
  readonly calls: { get: number; put: number; delete: number; query: number; transact: number };
  /** Writes an item straight to the table (a record stored before the test). */
  store(item: Item): void;
  /** Makes the next `count` commands fail with `error` (a throttled or unreachable table). */
  failNext(error: Error, count?: number): void;
}

type Items = Map<string, Item>;

/** Whether a write's condition holds for the item now at `id`. */
function holds(items: Items, condition: string | undefined, id: string) {
  if (condition === undefined) return true;
  if (condition === NOT_EXISTS) return !items.has(id);
  if (condition === EXISTS) return items.has(id);
  throw new Error(`memoryTable: unsupported condition ${condition}`);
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
  const v = value(compare[2]!);
  return { '=': sort === v, '<': sort < v, '<=': sort <= v, '>': sort > v, '>=': sort >= v }[
    compare[1] as '=' | '<' | '<=' | '>' | '>='
  ];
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
  if (command instanceof GetCommand) {
    calls.get += 1;
    return { Item: items.get(idOf(command.input.Key!)) };
  }
  if (command instanceof PutCommand) {
    calls.put += 1;
    const item = command.input.Item!;
    return writeOne(items, idOf(item), command.input.ConditionExpression, item);
  }
  if (command instanceof DeleteCommand) {
    calls.delete += 1;
    return writeOne(items, idOf(command.input.Key!), command.input.ConditionExpression);
  }
  if (command instanceof QueryCommand) {
    calls.query += 1;
    return query(items, command.input);
  }
  if (command instanceof TransactWriteCommand) {
    calls.transact += 1;
    return transact(items, command.input);
  }
  throw new Error('memoryTable: unexpected command');
}

export function memoryTable(): MemoryTable {
  const items: Items = new Map();
  const calls = { get: 0, put: 0, delete: 0, query: 0, transact: 0 };
  let failing: { error: Error; left: number } | undefined;
  const send = async (command: unknown): Promise<unknown> => {
    if (failing && failing.left > 0) {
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
    failNext(error, count = 1) {
      failing = { error, left: count };
    },
  };
}
