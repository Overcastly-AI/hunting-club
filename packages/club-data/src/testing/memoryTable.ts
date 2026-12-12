/**
 * The one in-memory stand-in for the club table in unit tests (no DynamoDB Local): GetItem,
 * PutItem and DeleteItem with club-data's existence conditions, TransactWriteItems of puts, and a
 * Query of one partition (of the table or of GSI1). Anything else fails the test, so a module that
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

function query(items: Items, input: QueryCommand['input']) {
  const pk = input.IndexName === GSI1 ? ATTR.GPK : ATTR.PK;
  if (input.IndexName !== undefined && input.IndexName !== GSI1) {
    throw new Error(`memoryTable: unknown index ${input.IndexName}`);
  }
  const value = input.ExpressionAttributeValues?.[':pk'];
  return { Items: [...items.values()].filter((item) => item[pk] === value) };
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
