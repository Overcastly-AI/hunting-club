/**
 * Who is on each radio channel, for "Delivered to N of M" in a group chat (docs/SPEC.md
 * "Mesh protocol"): the other radios heard on that channel recently. A node in the radio's node DB
 * is not enough: it holds strangers, repeaters, and radios heard on other channels or long ago.
 */
import type { HeardEvent, Unsubscribe } from '@huntclub/mesh';

import { CORE_CONFIG, type CoreConfig } from './config';
import { resolveContext, type CoreContext, type ResolvedContext } from './context';

export class ChannelHeard {
  private readonly ctx: ResolvedContext;
  private readonly config: CoreConfig['delivery'];
  /** When each node was last heard (phone clock, ms), by channel index. */
  private readonly heard = new Map<number, Map<number, number>>();
  private readonly off: Unsubscribe;

  constructor(ctx: CoreContext, config: Partial<CoreConfig['delivery']> = {}) {
    this.ctx = resolveContext(ctx);
    this.config = { ...CORE_CONFIG.delivery, ...config };
    this.off = this.ctx.client.on('heard', (e) => this.onHeard(e));
  }

  /** Other radios heard on `channel` within the window (groupHeardMs). */
  count(channel: number): number {
    const since = this.ctx.now() - this.config.groupHeardMs;
    let n = 0;
    for (const at of this.heard.get(channel)?.values() ?? []) if (at >= since) n++;
    return n;
  }

  dispose(): void {
    this.off();
    this.heard.clear();
  }

  private onHeard(e: HeardEvent): void {
    // A direct message decrypted with its sender's public key arrives as channel 0 from any radio
    // that knows ours: it never proves the sender is on that channel (as PartyService.onHeard).
    if (e.from === this.ctx.client.myNodeNum || e.pkiEncrypted) return;
    let nodes = this.heard.get(e.channel);
    if (!nodes) this.heard.set(e.channel, (nodes = new Map<number, number>()));
    nodes.set(e.from, this.ctx.now());
  }
}
