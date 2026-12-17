/**
 * App-level receipts (docs/SPEC.md "Mesh protocol" rules). A firmware ack on
 * a broadcast only proves one neighbour heard it, so every app that receives
 * a Text, CheckIn or HelpRequest answers with a tiny Receipt on our port.
 *
 * - ReceiptService sends receipts: de-duplicated per message, rate-limited
 *   per sender with a token bucket, and jittered so phones don't collide. Each goes
 *   back the way its message came (replyRoute.ts): on its channel, or to its sender
 *   alone for a direct message.
 * - DeliveryTracker counts "Delivered to N of M" for our own messages.
 */
import {
  AppMessageType,
  Emitter,
  appMessageKey,
  randomUint32,
  type AppMessage,
  type MeshClient,
  type Receipt,
  type Unsubscribe,
} from '@huntclub/mesh';
import {
  randomFraction,
  resolveContext,
  unixSeconds,
  type CoreContext,
  type ResolvedContext,
} from './context';
import { CORE_CONFIG, HOUR_MS, type CoreConfig } from './config';
import { replyRouteOf, type Arrival, type ReplyRoute } from './replyRoute';

/** Calls `cb` for every app message heard: first copies and repeats (a retry or a relay). */
export function onEveryCopy(client: MeshClient, cb: (message: AppMessage) => void): Unsubscribe {
  const handle = ({ message }: { message: AppMessage }) => cb(message);
  const offs = [client.on('appMessage', handle), client.on('appMessageRepeat', handle)];
  return () => offs.forEach((off) => off());
}

/** Calls `cb` for every Receipt from another node (first copies and repeats). */
export function onReceipt(client: MeshClient, cb: (receipt: Receipt) => void): Unsubscribe {
  return onEveryCopy(client, (message) => {
    if (message.type === AppMessageType.Receipt && message.sender !== client.myNodeNum) {
      cb(message);
    }
  });
}

/**
 * App message types that get a Receipt. Text messages get one too, and a shape shared in a
 * direct message, so it shows "Delivered" as a direct text does.
 */
export const RECEIPTED_TYPES: readonly AppMessageType[] = [
  AppMessageType.CheckIn,
  AppMessageType.HelpRequest,
  AppMessageType.SharedShape,
];

export type ReceiptPolicy = CoreConfig['receipts'];

interface Bucket {
  tokens: number;
  updatedAt: number;
}

/** "sender:messageId" (a text's packet id stands in for its message id). */
const receiptKey = (sender: number, id: number) => appMessageKey({ sender, id });

export class ReceiptService {
  private readonly ctx: ResolvedContext;
  private readonly policy: ReceiptPolicy;
  private readonly buckets = new Map<number, Bucket>();
  /** Last time we sent a receipt for "sender:messageId", oldest first. */
  private readonly answered = new Map<string, number>();
  private offs: Unsubscribe[] = [];
  /** Receipts not sent because of the rate limit (for diagnostics). */
  suppressed = 0;
  /** Receipts sent. */
  sent = 0;

  constructor(ctx: CoreContext, policy: Partial<ReceiptPolicy> = {}) {
    this.ctx = resolveContext(ctx);
    this.policy = { ...CORE_CONFIG.receipts, ...policy };
  }

  start(): this {
    const { client } = this.ctx;
    this.offs.push(
      client.on('text', (t) => this.consider(t.from, t.packetId, this.routeOf(t))),
      // A sender's retry of a message heard before (de-duplicated by the client) gets one again.
      client.on('appMessage', (e) => this.considerApp(e.message, this.routeOf(e))),
      client.on('appMessageRepeat', (e) => this.considerApp(e.message, this.routeOf(e))),
    );
    return this;
  }

  stop(): void {
    this.offs.forEach((off) => off());
    this.offs = [];
  }

  /**
   * A message these services did not hear but this phone already did (core's SafetyKeeper brings
   * back an Ask for a Hand heard before a relaunch or a new radio link): taken as answered just
   * now, so a copy heard within `repeatMinMs` gets no second receipt, and a later retry gets one
   * as usual (receipts go without an ack and can be lost; the sender retries until one arrives).
   */
  alreadyAnswered(sender: number, messageId: number): void {
    this.markAnswered(receiptKey(sender, messageId), this.ctx.now());
  }

  private routeOf(packet: Arrival): ReplyRoute {
    return replyRouteOf(packet, this.ctx.client.myNodeNum);
  }

  private considerApp(message: AppMessage, route: ReplyRoute): void {
    if (RECEIPTED_TYPES.includes(message.type)) this.consider(message.sender, message.id, route);
  }

  /**
   * At most one receipt per message each `repeatMinMs`, whether a copy comes as a first copy or
   * a sender's retry: a message answered before these services' client heard it (alreadyAnswered)
   * comes as a first copy.
   */
  private consider(sender: number, messageId: number, route: ReplyRoute): void {
    const { client, now } = this.ctx;
    if (sender === client.myNodeNum || sender === 0 || messageId === 0) return;
    const key = receiptKey(sender, messageId);
    const t = now();
    const last = this.answered.get(key);
    if (last !== undefined && t - last < this.policy.repeatMinMs) return;
    if (!this.takeToken(sender, t)) {
      this.suppressed++;
      return;
    }
    this.markAnswered(key, t);
    this.pruneAnswered(t);
    const delay = Math.floor(randomFraction(this.ctx.random) * this.policy.jitterMs);
    this.ctx.timers.setTimeout(() => this.send(messageId, route), delay);
  }

  private send(ackedId: number, route: ReplyRoute): void {
    const { client, random, now } = this.ctx;
    if (!client.myNodeNum) return;
    this.sent++;
    client.sendAppMessage(
      {
        type: AppMessageType.Receipt,
        id: randomUint32(random),
        sender: client.myNodeNum,
        ackedId,
        time: unixSeconds(now()),
      },
      // A receipt is itself the acknowledgement; don't spend airtime acking it.
      { ...route, wantAck: false },
    );
  }

  /** Kept oldest first, so pruneAnswered can stop at the first one still recent. */
  private markAnswered(key: string, t: number): void {
    this.answered.delete(key);
    this.answered.set(key, t);
  }

  private takeToken(sender: number, t: number): boolean {
    const { burst, refillMs } = this.policy;
    const b = this.buckets.get(sender) ?? { tokens: burst, updatedAt: t };
    b.tokens = Math.min(burst, b.tokens + (t - b.updatedAt) / refillMs);
    b.updatedAt = t;
    this.buckets.set(sender, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  private pruneAnswered(t: number): void {
    const horizon = Math.max(this.policy.repeatMinMs, HOUR_MS);
    for (const [k, at] of this.answered) {
      if (t - at < horizon) break;
      this.answered.delete(k);
    }
  }
}

export interface DeliveryState {
  /** App message id (or Meshtastic packet id for a text). */
  id: number;
  /** Distinct members who sent a Receipt. */
  deliveredTo: number[];
  /** How many members should receive it (party/club size minus us). */
  expected: number;
}

/** Counts receipts for our own messages: "Delivered to N of M". */
export class DeliveryTracker extends Emitter<{ delivery: DeliveryState }> {
  private readonly tracked = new Map<number, { expected: number; from: Set<number> }>();
  private readonly off: Unsubscribe;

  constructor(client: MeshClient) {
    super();
    this.off = onReceipt(client, (r) => this.record(r));
  }

  /** Start counting receipts for a message we sent. */
  track(id: number, expected: number): void {
    if (!this.tracked.has(id)) this.tracked.set(id, { expected, from: new Set() });
  }

  get(id: number): DeliveryState | undefined {
    const t = this.tracked.get(id);
    return t && { id, deliveredTo: [...t.from], expected: t.expected };
  }

  forget(id: number): void {
    this.tracked.delete(id);
  }

  dispose(): void {
    this.off();
    this.tracked.clear();
  }

  private record(r: Receipt): void {
    const t = this.tracked.get(r.ackedId);
    if (!t || t.from.has(r.sender)) return;
    t.from.add(r.sender);
    this.emit('delivery', this.get(r.ackedId)!);
  }
}
